import "server-only";

import { MongoServerError, type Db } from "mongodb";
import {
  archivedCampaign,
  CampaignError,
  newCampaign,
  restoredCampaign,
  revisionOf,
  updatedCampaign,
} from "./campaign-changes";
import type {
  Campaign,
  CampaignChangeType,
  CampaignInput,
  CampaignRevision,
  ChangedBy,
  NewCampaign,
} from "./schemas";
import {
  campaignImagesCollection,
  campaignRevisionsCollection,
  campaignsCollection,
} from "./queries";

// Writes for the admin; the rules are in campaign-changes.ts. Every change replaces the campaign
// only if its `revision` is still the one the editor loaded (optimistic locking), then appends a
// snapshot to `campaign_revisions`. No transactions: the local stack runs MongoDB without a replica
// set, and transactions have been unreliable on the Azure Cosmos DB deployments before. If the
// process dies between the two writes, the campaign is correct and that one snapshot is missing.

const withoutId = { projection: { _id: 0 } } as const;

/** Most recently changed first. Sorted in JS because Cosmos DB rejects unindexed sorts. */
export async function listCampaigns(db: Db): Promise<Campaign[]> {
  const campaigns = await campaignsCollection(db).find({}, withoutId).toArray();
  return campaigns.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getCampaign(db: Db, key: string): Promise<Campaign | null> {
  return campaignsCollection(db).findOne({ key }, withoutId);
}

/** Newest first. Sorted in JS so Cosmos DB doesn't need a separate index on `revision`. */
export async function listCampaignRevisions(db: Db, key: string): Promise<CampaignRevision[]> {
  const revisions = await campaignRevisionsCollection(db)
    .find({ campaignKey: key }, withoutId)
    .toArray();
  return revisions.sort((a, b) => b.revision - a.revision);
}

/** The image IDs among `ids` that aren't in `campaign_images`. */
export async function missingCampaignImages(db: Db, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const found = await campaignImagesCollection(db)
    .find({ _id: { $in: ids } }, { projection: { _id: 1 } })
    .toArray();
  const present = new Set(found.map((img) => img._id));
  return ids.filter((id) => !present.has(id));
}

const isDuplicateKey = (err: unknown) => err instanceof MongoServerError && err.code === 11000;

/** Creates revision 1. Keys are never reused: an archived campaign keeps its key. */
export async function createCampaign(
  db: Db,
  input: NewCampaign,
  by: ChangedBy,
  now: Date = new Date(),
  changeType: Extract<CampaignChangeType, "create" | "import"> = "create",
): Promise<Campaign> {
  const campaign = newCampaign(input, by, now);
  try {
    // Copy, because insertOne adds _id to the object it is given.
    await campaignsCollection(db).insertOne({ ...campaign });
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw new CampaignError("key-taken", `The key ${campaign.key} is already used`);
    }
    throw err;
  }
  await campaignRevisionsCollection(db).insertOne(revisionOf(campaign, changeType, by, now));
  return campaign;
}

async function change(
  db: Db,
  key: string,
  expectedRevision: number,
  changeType: CampaignChangeType,
  by: ChangedBy,
  now: Date,
  apply: (current: Campaign) => Campaign,
): Promise<Campaign> {
  const current = await getCampaign(db, key);
  if (!current) throw new CampaignError("not-found", `No campaign with the key ${key}`);
  const next = apply(current);
  const result = await campaignsCollection(db).replaceOne(
    { key, revision: expectedRevision },
    next,
  );
  if (result.matchedCount === 0) {
    // Someone else saved between our read and this write.
    throw new CampaignError(
      "conflict",
      `The campaign changed since revision ${expectedRevision}; reload it`,
    );
  }
  await campaignRevisionsCollection(db).insertOne(revisionOf(next, changeType, by, now));
  return next;
}

/** Replaces the editable fields. Validity left out of `input` is cleared; notes and content default. */
export async function updateCampaign(
  db: Db,
  key: string,
  expectedRevision: number,
  input: CampaignInput,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<Campaign> {
  return change(db, key, expectedRevision, "update", by, now, (current) =>
    updatedCampaign(current, expectedRevision, input, by, now),
  );
}

export async function archiveCampaign(
  db: Db,
  key: string,
  expectedRevision: number,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<Campaign> {
  return change(db, key, expectedRevision, "archive", by, now, (current) =>
    archivedCampaign(current, expectedRevision, by, now),
  );
}

/** Brings an archived campaign back as a draft, so it goes live only when someone activates it again. */
export async function restoreCampaign(
  db: Db,
  key: string,
  expectedRevision: number,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<Campaign> {
  return change(db, key, expectedRevision, "restore", by, now, (current) =>
    restoredCampaign(current, expectedRevision, by, now),
  );
}
