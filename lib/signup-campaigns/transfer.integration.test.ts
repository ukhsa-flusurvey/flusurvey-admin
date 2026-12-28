import type { Db } from "mongodb";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  archiveCampaign,
  createCampaign,
  exportCampaigns,
  getCampaign,
  importCampaign,
  listCampaignRevisions,
  previewImport,
  updateCampaign,
} from "./admin-queries";
import { checkStoredCampaignImage, processCampaignImage, saveCampaignImage } from "./images";
import { campaignExportSchema, type CampaignExport, type ChangedBy } from "./schemas";
import { getCampaignImage } from "./queries";
import { setupTestMongo } from "./test/mongo";
import { imagesToSend } from "./transfer";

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

/** Imports like the dialog: one request per campaign, each image sent once. */
async function importLikeTheDialog(
  db: Db,
  file: CampaignExport,
  selected: Array<{ key: string; expectedRevision: number | null }>,
  by: ChangedBy,
  now: Date,
) {
  const stored = new Set<string>();
  const results = [];
  for (const { key, expectedRevision } of selected) {
    const campaign = file.campaigns.find((c) => c.key === key)!;
    const images = imagesToSend(file, campaign, stored);
    results.push({
      key,
      result: await importCampaign(db, campaign, expectedRevision, images, by, now),
    });
    for (const image of images) stored.add(image.id);
  }
  return results;
}

describe("export and import", () => {
  it("brings campaigns and images into an empty environment, then finds them unchanged", async () => {
    const image = await seedStaging();
    const file = await exportFile(["fair", "old"]);
    expect(file.images.map((img) => img.id)).toEqual([image.id]);

    const preview = await previewImport(production(), file.campaigns);
    expect(preview.map((p) => [p.key, p.result])).toEqual([
      ["fair", "new"],
      ["old", "new"],
    ]);
    expect(await getCampaign(production(), "fair")).toBeNull();

    const selected = preview.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect(await importLikeTheDialog(production(), file, selected, bob, t1)).toEqual([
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

    const again = await previewImport(production(), file.campaigns);
    expect(again.map((p) => p.result)).toEqual(["unchanged", "unchanged"]);
    const same = again.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect(
      (await importLikeTheDialog(production(), file, same, bob, t1)).map((r) => r.result),
    ).toEqual(["unchanged", "unchanged"]);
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
    const [fair] = await previewImport(production(), file.campaigns);
    expect(fair).toMatchObject({ result: "changed", currentRevision: 1 });
    expect(fair.differences[0]).toMatchObject({ before: "Fair 2025", after: "Fair" });

    await importLikeTheDialog(production(), file, [{ key: "fair", expectedRevision: 1 }], bob, t1);
    const revisions = await listCampaignRevisions(production(), "fair");
    expect(revisions.map((r) => r.changeType)).toEqual(["import", "create"]);
    expect(await getCampaign(production(), "old")).toBeNull();
  });

  it("leaves alone a campaign that changed since the preview, and imports the others", async () => {
    await seedStaging();
    await createCampaign(production(), { key: "fair", label: "A", status: "draft" }, bob, t0);
    const file = await exportFile(["fair", "old"]);
    const preview = await previewImport(production(), file.campaigns);
    await updateCampaign(production(), "fair", 1, { label: "B", status: "draft" }, bob, t1);

    const selected = preview.map((p) => ({ key: p.key, expectedRevision: p.currentRevision }));
    expect(await importLikeTheDialog(production(), file, selected, bob, t1)).toEqual([
      { key: "fair", result: "conflict" },
      { key: "old", result: "imported" },
    ]);
    expect(await getCampaign(production(), "fair")).toMatchObject({ label: "B", revision: 2 });
  });

  it("refuses an image whose bytes don't match its ID, before writing anything", async () => {
    await seedStaging();
    const file = await exportFile(["fair"]);
    file.images[0].dataBase64 = Buffer.from("something else").toString("base64");
    await expect(checkStoredCampaignImage(file.images[0])).rejects.toMatchObject({
      code: "invalid-image",
    });
    await expect(
      importLikeTheDialog(production(), file, [{ key: "fair", expectedRevision: null }], bob, t1),
    ).rejects.toMatchObject({ code: "invalid-image" });
    expect(await getCampaign(production(), "fair")).toBeNull();
  });

  it("refuses a campaign whose image was neither sent nor stored", async () => {
    await seedStaging();
    const file = await exportFile(["fair"]);
    await expect(
      importCampaign(production(), file.campaigns[0], null, [], bob, t1),
    ).rejects.toMatchObject({ code: "unknown-image" });
    expect(await getCampaign(production(), "fair")).toBeNull();
  });

  it("sends an image two campaigns share once", async () => {
    const image = await seedStaging();
    const fair = (await getCampaign(staging(), "fair"))!;
    await createCampaign(
      staging(),
      { key: "fair-two", label: "Fair two", status: "draft", content: fair.content },
      alice,
      t0,
    );
    const file = await exportFile(["fair", "fair-two"]);
    expect(file.images.map((img) => img.id)).toEqual([image.id]);
    expect(imagesToSend(file, file.campaigns[1], new Set([image.id]))).toEqual([]);
    expect(
      await importLikeTheDialog(
        production(),
        file,
        [
          { key: "fair", expectedRevision: null },
          { key: "fair-two", expectedRevision: null },
        ],
        bob,
        t1,
      ),
    ).toEqual([
      { key: "fair", result: "imported" },
      { key: "fair-two", result: "imported" },
    ]);
  });

  it("names a campaign that doesn't exist", async () => {
    await expect(exportCampaigns(staging(), ["nope"])).rejects.toMatchObject({
      code: "not-found",
    });
  });
});
