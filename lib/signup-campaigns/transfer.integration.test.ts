import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  archiveCampaign,
  createCampaign,
  exportCampaigns,
  getCampaign,
  importCampaigns,
  listCampaignRevisions,
  previewImport,
  updateCampaign,
} from "./admin-queries";
import { processCampaignImage, saveCampaignImage } from "./images";
import { campaignExportSchema } from "./schemas";
import { getCampaignImage } from "./queries";
import { setupTestMongo } from "./test/mongo";

// Two databases, as two environments.
const staging = setupTestMongo();
const production = setupTestMongo();
const alice = { id: "u1", email: "alice@example.com" };
const bob = { id: "u2", email: "bob@example.com" };
const t0 = new Date("2026-12-01T10:00:00Z");
const t1 = new Date("2026-12-02T10:00:00Z");

async function seedStaging() {
  const image = await processCampaignImage(
    await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c81e3c" } })
      .jpeg()
      .toBuffer(),
  );
  await saveCampaignImage(staging(), image, alice, t0);
  await createCampaign(
    staging(),
    {
      key: "fair",
      label: "Fair",
      status: "active",
      validUntil: new Date("2027-01-31T18:00:00Z"),
      content: { en: { lang: "en", bodyMarkdown: "Hello", imageId: image.id, imageAlt: "Red" } },
    },
    alice,
    t0,
  );
  await createCampaign(staging(), { key: "old", label: "Old", status: "active" }, alice, t0);
  await archiveCampaign(staging(), "old", 1, alice, t0);
  return image;
}

/** As it arrives: through JSON and the schema. */
const exportFile = async (keys: string[]) =>
  campaignExportSchema.parse(JSON.parse(JSON.stringify(await exportCampaigns(staging(), keys))));

describe("export and import", () => {
  it("brings campaigns and images into an empty environment, then finds them unchanged", async () => {
    const image = await seedStaging();
    const file = await exportFile(["fair", "old"]);
    expect(file.images.map((img) => img.id)).toEqual([image.id]);

    const preview = await previewImport(production(), file);
    expect(preview.map((p) => [p.key, p.result])).toEqual([
      ["fair", "new"],
      ["old", "new"],
    ]);
    expect(await getCampaign(production(), "fair")).toBeNull();

    const selected = preview.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect(await importCampaigns(production(), file, selected, bob, t1)).toEqual([
      { key: "fair", result: "imported" },
      { key: "old", result: "imported" },
    ]);
    const fair = await getCampaign(production(), "fair");
    expect(fair).toMatchObject({ label: "Fair", status: "active", revision: 1, createdBy: bob });
    expect(fair?.content).toEqual((await getCampaign(staging(), "fair"))?.content);
    expect((await getCampaignImage(production(), image.id))?.data.equals(image.data)).toBe(true);
    expect(await getCampaign(production(), "old")).toMatchObject({ archivedBy: bob });
    const [revision] = await listCampaignRevisions(production(), "fair");
    expect(revision).toMatchObject({ revision: 1, changeType: "import", changedBy: bob });

    const again = await previewImport(production(), file);
    expect(again.map((p) => p.result)).toEqual(["unchanged", "unchanged"]);
    const same = again.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect((await importCampaigns(production(), file, same, bob, t1)).map((r) => r.result)).toEqual(
      ["unchanged", "unchanged"],
    );
    expect(await listCampaignRevisions(production(), "fair")).toHaveLength(1);
  });

  it("adds one revision for a changed campaign and leaves unselected ones alone", async () => {
    await seedStaging();
    await createCampaign(
      production(),
      { key: "fair", label: "Fair 2025", status: "draft" },
      bob,
      t0,
    );
    const file = await exportFile(["fair", "old"]);
    const [fair] = await previewImport(production(), file);
    expect(fair).toMatchObject({ result: "changed", currentRevision: 1 });
    expect(fair.differences[0]).toMatchObject({ before: "Fair 2025", after: "Fair" });

    await importCampaigns(production(), file, [{ key: "fair", expectedRevision: 1 }], bob, t1);
    const revisions = await listCampaignRevisions(production(), "fair");
    expect(revisions.map((r) => r.changeType)).toEqual(["import", "create"]);
    expect(await getCampaign(production(), "old")).toBeNull();
  });

  it("leaves alone a campaign that changed since the preview, and imports the others", async () => {
    await seedStaging();
    await createCampaign(production(), { key: "fair", label: "A", status: "draft" }, bob, t0);
    const file = await exportFile(["fair", "old"]);
    const preview = await previewImport(production(), file);
    await updateCampaign(production(), "fair", 1, { label: "B", status: "draft" }, bob, t1);

    const selected = preview.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect(await importCampaigns(production(), file, selected, bob, t1)).toEqual([
      { key: "fair", result: "conflict" },
      { key: "old", result: "imported" },
    ]);
    expect(await getCampaign(production(), "fair")).toMatchObject({ label: "B", revision: 2 });
  });

  it("refuses an image whose bytes don't match its ID, before writing anything", async () => {
    await seedStaging();
    const file = await exportFile(["fair"]);
    file.images[0].dataBase64 = Buffer.from("something else").toString("base64");
    await expect(previewImport(production(), file)).rejects.toMatchObject({
      code: "invalid-image",
    });
    await expect(
      importCampaigns(production(), file, [{ key: "fair", expectedRevision: null }], bob, t1),
    ).rejects.toMatchObject({ code: "invalid-image" });
    expect(await getCampaign(production(), "fair")).toBeNull();
  });

  it("names a campaign that doesn't exist", async () => {
    await expect(exportCampaigns(staging(), ["nope"])).rejects.toMatchObject({
      code: "not-found",
    });
  });
});
