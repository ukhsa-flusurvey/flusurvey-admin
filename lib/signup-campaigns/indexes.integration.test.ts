import { describe, expect, it } from "vitest";
import { ensureSignupCampaignIndexes, missingSignupCampaignIndexes } from "./indexes";
import { campaignsCollection } from "./queries";
import { setupTestMongo } from "./test/mongo";

const db = setupTestMongo();

describe("missingSignupCampaignIndexes", () => {
  it("names both indexes in an empty database, and none once they're created", async () => {
    await db().dropDatabase();
    expect(await missingSignupCampaignIndexes(db())).toEqual([
      "key_unique",
      "campaignKey_revision_unique",
    ]);
    await ensureSignupCampaignIndexes(db());
    await ensureSignupCampaignIndexes(db());
    expect(await missingSignupCampaignIndexes(db())).toEqual([]);
  });

  it("doesn't count an index on the key that isn't unique", async () => {
    await db().dropDatabase();
    await campaignsCollection(db()).createIndex({ key: 1 }, { name: "key_plain" });
    expect(await missingSignupCampaignIndexes(db())).toContain("key_unique");
  });
});
