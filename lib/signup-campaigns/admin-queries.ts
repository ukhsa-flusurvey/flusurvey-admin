import "server-only";

import { MongoServerError, type Db } from "mongodb";
import {
  archivedCampaign,
  CampaignError,
  importedCampaign,
  newCampaign,
  restoredCampaign,
  revisionOf,
  updatedCampaign,
} from "./campaign-changes";
import type {
  Campaign,
  CampaignChangeType,
  CampaignExport,
  CampaignInput,
  CampaignRevision,
  ChangedBy,
  NewCampaign,
} from "./schemas";
import { CAMPAIGN_EXPORT_FORMAT } from "./schemas";
import { checkStoredCampaignImage, saveCampaignImage } from "./images";
import {
  campaignImagesCollection,
  campaignRevisionsCollection,
  campaignsCollection,
  getCampaignImage,
} from "./queries";
import {
  campaignImageIds,
  previewCampaignImport,
  toExportedCampaign,
  type CampaignImportPreview,
} from "./transfer";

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
): Promise<Campaign> {
  return insertCampaign(db, newCampaign(input, by, now), "create", by, now);
}

async function insertCampaign(
  db: Db,
  campaign: Campaign,
  changeType: Extract<CampaignChangeType, "create" | "import">,
  by: ChangedBy,
  now: Date,
): Promise<Campaign> {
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

/** The named campaigns' current state with the images they show, to import elsewhere. */
export async function exportCampaigns(
  db: Db,
  keys: string[],
  now: Date = new Date(),
): Promise<CampaignExport> {
  const campaigns = await campaignsCollection(db)
    .find({ key: { $in: keys } }, withoutId)
    .sort({ key: 1 })
    .toArray();
  const found = new Set(campaigns.map((c) => c.key));
  const gone = keys.find((key) => !found.has(key));
  if (gone) throw new CampaignError("not-found", `No campaign with the key ${gone}`);

  const images = await Promise.all(
    campaignImageIds(campaigns).map(async (id) => {
      const image = await getCampaignImage(db, id);
      if (!image) {
        const user = campaigns.find((c) => campaignImageIds([c]).includes(id));
        throw new CampaignError("unknown-image", `The image of ${user?.key} isn't stored`);
      }
      return { id, mimeType: image.mimeType, dataBase64: image.data.toString("base64") };
    }),
  );
  return {
    format: CAMPAIGN_EXPORT_FORMAT,
    version: 1,
    exportedAt: now.toISOString(),
    campaigns: campaigns.map(toExportedCampaign),
    images,
  };
}

/** Checks the file's images like an import and says what it would change, without writing. */
export async function previewImport(
  db: Db,
  file: CampaignExport,
): Promise<CampaignImportPreview[]> {
  await Promise.all(file.images.map(checkStoredCampaignImage));
  const stored = await campaignsCollection(db)
    .find({ key: { $in: file.campaigns.map((c) => c.key) } }, withoutId)
    .toArray();
  const byKey = new Map(stored.map((c) => [c.key, c]));
  return file.campaigns.map((c) => previewCampaignImport(byKey.get(c.key), c));
}

export interface CampaignImportResult {
  key: string;
  /** `conflict`: the stored campaign changed since the preview, so it was left alone. */
  result: "imported" | "unchanged" | "conflict";
}

/**
 * Imports the selected campaigns of a file, each as one `import` revision on top of the revision
 * the preview showed (null for a new one). A campaign that is already the same gets no revision,
 * and one that changed since the preview is left alone while the others are imported.
 */
export async function importCampaigns(
  db: Db,
  file: CampaignExport,
  selected: Array<{ key: string; expectedRevision: number | null }>,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<CampaignImportResult[]> {
  const incoming = selected.map(({ key, expectedRevision }) => {
    const campaign = file.campaigns.find((c) => c.key === key);
    if (!campaign) throw new CampaignError("not-found", `The file has no campaign ${key}`);
    return { campaign, expectedRevision };
  });

  // Images first, so no campaign is stored without its image.
  const imageIds = new Set(campaignImageIds(incoming.map((i) => i.campaign)));
  const images = await Promise.all(
    file.images.filter((img) => imageIds.has(img.id)).map(checkStoredCampaignImage),
  );
  for (const image of images) await saveCampaignImage(db, image, by, now);

  const results: CampaignImportResult[] = [];
  for (const { campaign, expectedRevision } of incoming) {
    const { key } = campaign;
    const current = await getCampaign(db, key);
    if ((current?.revision ?? null) !== expectedRevision) {
      results.push({ key, result: "conflict" });
      continue;
    }
    if (previewCampaignImport(current, campaign).result === "unchanged") {
      results.push({ key, result: "unchanged" });
      continue;
    }
    try {
      if (expectedRevision === null) {
        await insertCampaign(db, importedCampaign(null, campaign, by, now), "import", by, now);
      } else {
        await change(db, key, expectedRevision, "import", by, now, (latest) =>
          importedCampaign(latest, campaign, by, now),
        );
      }
      results.push({ key, result: "imported" });
    } catch (err) {
      // Someone saved it between our read and the write.
      if (!(err instanceof CampaignError) || !["conflict", "key-taken"].includes(err.code)) {
        throw err;
      }
      results.push({ key, result: "conflict" });
    }
  }
  return results;
}
