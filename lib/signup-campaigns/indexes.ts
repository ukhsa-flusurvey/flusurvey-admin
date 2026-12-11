import "server-only";

import type { Db } from "mongodb";
import { SIGNUP_CAMPAIGN_COLLECTIONS } from "./queries";

// The unique indexes are what keep keys unique and revisions in order, so the admin refuses
// campaign writes until they exist (`missingSignupCampaignIndexes`), and admins create them from
// the module's "Database setup" card.

const INDEXES = [
  {
    collection: SIGNUP_CAMPAIGN_COLLECTIONS.campaigns,
    keys: { key: 1 },
    name: "key_unique",
  },
  {
    collection: SIGNUP_CAMPAIGN_COLLECTIONS.revisions,
    keys: { campaignKey: 1, revision: -1 },
    name: "campaignKey_revision_unique",
  },
] as const;

/** Creates the indexes the campaign collections rely on. Safe to run again. */
export async function ensureSignupCampaignIndexes(db: Db): Promise<void> {
  for (const index of INDEXES) {
    await db
      .collection(index.collection)
      .createIndex(index.keys, { unique: true, name: index.name });
  }
}

const sameKeys = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  JSON.stringify(Object.entries(a)) === JSON.stringify(Object.entries(b));

/** The names of the required indexes that don't exist (as unique indexes on the right fields). */
export async function missingSignupCampaignIndexes(db: Db): Promise<string[]> {
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name),
  );
  const missing: string[] = [];
  for (const index of INDEXES) {
    // listIndexes fails on a collection that doesn't exist yet.
    const found = existing.has(index.collection)
      ? await db.collection(index.collection).listIndexes().toArray()
      : [];
    if (!found.some((i) => i.unique === true && sameKeys(i.key, index.keys))) {
      missing.push(index.name);
    }
  }
  return missing;
}
