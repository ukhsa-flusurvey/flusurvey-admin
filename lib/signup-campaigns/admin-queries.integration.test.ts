import { describe, expect, it } from "vitest";
import {
  archiveCampaign,
  createCampaign,
  getCampaign,
  listCampaignRevisions,
  listCampaigns,
  restoreCampaign,
  restoreCampaignRevision,
  updateCampaign,
} from "./admin-queries";
import { CampaignError } from "./campaign-changes";
import { getLiveCampaigns, campaignsCollection } from "./queries";
import { setupTestMongo } from "./test/mongo";

const db = setupTestMongo();
const alice = { id: "u1", email: "alice@example.com" };
const bob = { id: "u2", email: "bob@example.com" };
const t0 = new Date("2026-12-01T10:00:00Z");
const t1 = new Date("2026-12-02T10:00:00Z");
const t2 = new Date("2026-12-03T10:00:00Z");

const welcome = { en: { lang: "en", headline: "Welcome", bodyMarkdown: "Thanks for coming" } };

const expectCode = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(CampaignError);
  await expect(promise).rejects.toMatchObject({ code });
};

describe("createCampaign", () => {
  it("stores revision 1 and its snapshot", async () => {
    const created = await createCampaign(
      db(),
      { key: "NSL26", label: "NSL", status: "active", content: welcome },
      alice,
      t0,
    );
    expect(created).toMatchObject({ key: "nsl26", revision: 1, createdBy: alice, updatedAt: t0 });

    expect(await getCampaign(db(), "nsl26")).toEqual(created);
    const revisions = await listCampaignRevisions(db(), "nsl26");
    expect(revisions).toEqual([
      {
        campaignKey: "nsl26",
        revision: 1,
        changeType: "create",
        snapshot: created,
        changedBy: alice,
        changedAt: t0,
      },
    ]);
  });

  it("leaves out optional fields passed as undefined", async () => {
    await createCampaign(
      db(),
      {
        key: "abc",
        label: "A",
        status: "active",
        validFrom: undefined,
        validUntil: undefined,
        content: {
          en: {
            lang: "en",
            headline: "Hi",
            bodyMarkdown: "",
            imageId: undefined,
            imageAlt: undefined,
          },
        },
      },
      alice,
      t0,
    );
    const stored = await campaignsCollection(db()).findOne({ key: "abc" });
    expect(stored).not.toHaveProperty("validUntil");
    expect(stored?.content.en).not.toHaveProperty("imageId");
    expect((await getLiveCampaigns(db())).map((c) => c.key)).toEqual(["abc"]);

    const updated = await updateCampaign(
      db(),
      "abc",
      1,
      { label: "A", status: "active", validUntil: undefined },
      alice,
      t1,
    );
    expect(await campaignsCollection(db()).findOne({ key: "abc" })).not.toHaveProperty(
      "validUntil",
    );
    await archiveCampaign(db(), "abc", updated.revision, alice, t2);
    const [latest] = await listCampaignRevisions(db(), "abc");
    expect(latest.snapshot).not.toHaveProperty("validFrom");
  });

  it("never reuses a key, even of an archived campaign", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "active" }, alice, t0);
    await archiveCampaign(db(), "abc", 1, alice, t1);
    await expectCode(
      createCampaign(db(), { key: "abc", label: "B", status: "draft" }, bob, t2),
      "key-taken",
    );
    expect(await listCampaignRevisions(db(), "abc")).toHaveLength(2);
  });

  it("rejects invalid input without writing", async () => {
    await expect(
      createCampaign(db(), { key: "Bad Key", label: "x", status: "draft" }, alice),
    ).rejects.toThrow();
    expect(await listCampaigns(db())).toEqual([]);
  });
});

describe("listCampaigns", () => {
  it("returns campaigns most recently updated first", async () => {
    await createCampaign(db(), { key: "oldest", label: "Oldest", status: "draft" }, alice, t0);
    await createCampaign(db(), { key: "middle", label: "Middle", status: "draft" }, alice, t1);
    await updateCampaign(db(), "oldest", 1, { label: "Oldest edited", status: "draft" }, bob, t2);

    const campaigns = await listCampaigns(db());
    expect(campaigns.map((c) => c.key)).toEqual(["oldest", "middle"]);
  });
});

describe("updateCampaign", () => {
  it("writes a new revision with who and when", async () => {
    await createCampaign(
      db(),
      { key: "abc", label: "A", status: "draft", validUntil: t2 },
      alice,
      t0,
    );
    const updated = await updateCampaign(
      db(),
      "abc",
      1,
      { label: "A2", status: "active", content: welcome },
      bob,
      t1,
    );

    expect(updated).toMatchObject({
      key: "abc",
      label: "A2",
      status: "active",
      revision: 2,
      createdBy: alice,
      createdAt: t0,
      updatedBy: bob,
      updatedAt: t1,
    });
    expect(updated.validUntil).toBeUndefined();
    const stored = await campaignsCollection(db()).findOne({ key: "abc" });
    expect(stored).not.toHaveProperty("validUntil");

    const revisions = await listCampaignRevisions(db(), "abc");
    expect(revisions.map((r) => [r.revision, r.changeType, r.changedBy.id])).toEqual([
      [2, "update", "u2"],
      [1, "create", "u1"],
    ]);
    expect(revisions[0].snapshot).toEqual(updated);
    expect(revisions[1].snapshot.label).toBe("A");
  });

  it("refuses a save based on an old revision", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "draft" }, alice, t0);
    await updateCampaign(db(), "abc", 1, { label: "Alice", status: "draft" }, alice, t1);
    await expectCode(
      updateCampaign(db(), "abc", 1, { label: "Bob", status: "draft" }, bob, t2),
      "conflict",
    );

    expect((await getCampaign(db(), "abc"))?.label).toBe("Alice");
    expect(await listCampaignRevisions(db(), "abc")).toHaveLength(2);
  });

  it("lets only one of two simultaneous saves win", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "draft" }, alice, t0);
    const results = await Promise.allSettled([
      updateCampaign(db(), "abc", 1, { label: "Alice", status: "draft" }, alice, t1),
      updateCampaign(db(), "abc", 1, { label: "Bob", status: "draft" }, bob, t1),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: "conflict" });
    expect(await listCampaignRevisions(db(), "abc")).toHaveLength(2);
  });

  it("reports a missing campaign and refuses to edit an archived one", async () => {
    await expectCode(
      updateCampaign(db(), "nope", 1, { label: "x", status: "draft" }, alice),
      "not-found",
    );
    await createCampaign(db(), { key: "abc", label: "A", status: "draft" }, alice, t0);
    await archiveCampaign(db(), "abc", 1, alice, t1);
    await expectCode(
      updateCampaign(db(), "abc", 2, { label: "x", status: "draft" }, alice),
      "archived",
    );
  });
});

describe("archive and restore", () => {
  it("archives and restores as a draft, each with a revision", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "active" }, alice, t0);

    const archived = await archiveCampaign(db(), "abc", 1, bob, t1);
    expect(archived).toMatchObject({ revision: 2, archivedAt: t1, archivedBy: bob });
    await expectCode(archiveCampaign(db(), "abc", 2, bob), "archived");

    const restored = await restoreCampaign(db(), "abc", 2, alice, t2);
    expect(restored).toMatchObject({ revision: 3, status: "draft", updatedBy: alice });
    expect(restored.archivedAt).toBeUndefined();
    expect(restored.archivedBy).toBeUndefined();
    await expectCode(restoreCampaign(db(), "abc", 3, alice), "not-archived");

    const revisions = await listCampaignRevisions(db(), "abc");
    expect(revisions.map((r) => r.changeType)).toEqual(["restore", "archive", "create"]);
    expect(revisions[1].snapshot.archivedAt).toEqual(t1);
  });

  it("checks the revision when archiving", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "active" }, alice, t0);
    await updateCampaign(db(), "abc", 1, { label: "A2", status: "active" }, alice, t1);
    await expectCode(archiveCampaign(db(), "abc", 1, bob), "conflict");
  });
});

describe("restoreCampaignRevision", () => {
  it("makes the first of four versions current again as a fifth revision", async () => {
    await createCampaign(
      db(),
      { key: "abc", label: "A", status: "active", content: welcome },
      alice,
      t0,
    );
    await updateCampaign(db(), "abc", 1, { label: "B", status: "active" }, bob, t1);
    await updateCampaign(db(), "abc", 2, { label: "C", status: "active" }, alice, t1);
    await updateCampaign(db(), "abc", 3, { label: "D", status: "active" }, bob, t1);

    const restored = await restoreCampaignRevision(db(), "abc", 4, 1, alice, t2);
    expect(restored).toMatchObject({ label: "A", content: welcome, revision: 5, updatedBy: alice });
    expect(await getCampaign(db(), "abc")).toEqual(restored);

    const revisions = await listCampaignRevisions(db(), "abc");
    expect(revisions.map((r) => [r.revision, r.changedBy.id, r.snapshot.label])).toEqual([
      [5, "u1", "A"],
      [4, "u2", "D"],
      [3, "u1", "C"],
      [2, "u2", "B"],
      [1, "u1", "A"],
    ]);
    expect(revisions[0]).toMatchObject({ changeType: "restore", restoredRevision: 1 });
    expect(revisions[1]).not.toHaveProperty("restoredRevision");
  });

  it("refuses a revision that doesn't exist or a campaign that moved on", async () => {
    await createCampaign(db(), { key: "abc", label: "A", status: "draft" }, alice, t0);
    await updateCampaign(db(), "abc", 1, { label: "B", status: "draft" }, alice, t1);
    await expectCode(restoreCampaignRevision(db(), "abc", 2, 9, alice), "not-found");
    await expectCode(restoreCampaignRevision(db(), "abc", 1, 1, alice), "conflict");
  });
});

describe("getLiveCampaigns", () => {
  it("returns only campaigns live at the given time", async () => {
    const now = new Date("2026-12-07T12:00:00Z");
    await createCampaign(
      db(),
      { key: "live", label: "L", status: "active", content: welcome },
      alice,
      t0,
    );
    await createCampaign(db(), { key: "draft", label: "D", status: "draft" }, alice, t0);
    await createCampaign(
      db(),
      { key: "later", label: "S", status: "active", validFrom: new Date("2026-12-08") },
      alice,
      t0,
    );
    await createCampaign(
      db(),
      { key: "ended", label: "E", status: "active", validUntil: now },
      alice,
      t0,
    );
    await createCampaign(
      db(),
      {
        key: "window",
        label: "W",
        status: "active",
        validFrom: t0,
        validUntil: new Date("2027-01-01"),
      },
      alice,
      t0,
    );
    await createCampaign(db(), { key: "gone", label: "G", status: "active" }, alice, t0);
    await archiveCampaign(db(), "gone", 1, alice, t1);

    const live = await getLiveCampaigns(db(), now);
    expect(live.map((c) => c.key).sort()).toEqual(["live", "window"]);
    expect(live.find((c) => c.key === "live")).toEqual({
      key: "live",
      status: "active",
      content: welcome,
    });
  });
});
