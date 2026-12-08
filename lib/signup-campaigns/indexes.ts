import "server-only";

import type { Db } from "mongodb";
import { campaignRevisionsCollection, campaignsCollection } from "./queries";

/**
 * Creates the indexes the campaign collections rely on. Safe to run again. The unique indexes are
 * what keep keys unique and revisions in order, so run this before the first write in a database.
 */
export async function ensureSignupCampaignIndexes(db: Db): Promise<void> {
  await campaignsCollection(db).createIndex({ key: 1 }, { unique: true, name: "key_unique" });
  await campaignRevisionsCollection(db).createIndex(
    { campaignKey: 1, revision: -1 },
    { unique: true, name: "campaignKey_revision_unique" },
  );
}
