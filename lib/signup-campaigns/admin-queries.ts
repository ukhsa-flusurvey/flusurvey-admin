import "server-only";

import { MongoServerError, type Db } from "mongodb";
import {
  archivedCampaign,
  campaignWithOldVersion,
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
  ExportedCampaign,
  ExportedImage,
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
  restoredRevision?: number,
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
  await campaignRevisionsCollection(db).insertOne(
    revisionOf(next, changeType, by, now, restoredRevision),
  );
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

/** Makes an earlier version current again, as a new revision; the campaign keeps its status. */
export async function restoreCampaignRevision(
  db: Db,
  key: string,
  expectedRevision: number,
  revision: number,
  by: ChangedBy,
  now: Date = new Date(),
): Promise<Campaign> {
  const old = await campaignRevisionsCollection(db).findOne({ campaignKey: key, revision });
  if (!old) throw new CampaignError("not-found", `${key} has no revision ${revision}`);
  return change(
    db,
    key,
    expectedRevision,
    "restore",
    by,
    now,
    (current) => campaignWithOldVersion(current, expectedRevision, old.snapshot, by, now),
    revision,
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

/** What importing these campaigns would change, without writing. */
export async function previewImport(
  db: Db,
  campaigns: ExportedCampaign[],
): Promise<CampaignImportPreview[]> {
  const stored = await campaignsCollection(db)
    .find({ key: { $in: campaigns.map((c) => c.key) } }, withoutId)
    .toArray();
  const byKey = new Map(stored.map((c) => [c.key, c]));
  return campaigns.map((c) => previewCampaignImport(byKey.get(c.key), c));
}

/**
 * `conflict`: the stored campaign changed since the preview, so it was left alone. `unchanged`:
 * it is already the same, so it got no revision.
 */
export type CampaignImportResult = "imported" | "unchanged" | "conflict";

/**
 * Imports one campaign of a file as an `import` revision on top of the revision the preview showed
 * (null for a new one). `images` are those of its images not yet sent; they are checked and stored
 * first, and the campaign is refused if any of its images is still missing.
 */
export async function importCampaign(
  db: Db,
  campaign: ExportedCampaign,
  expectedRevision: number | null,
  images: ExportedImage[],
  by: ChangedBy,
  now: Date = new Date(),
): Promise<CampaignImportResult> {
  const checked = await Promise.all(images.map(checkStoredCampaignImage));
  for (const image of checked) await saveCampaignImage(db, image, by, now);
  const [missing] = await missingCampaignImages(db, campaignImageIds([campaign]));
  if (missing) {
    throw new CampaignError("unknown-image", `The image ${missing.slice(0, 8)}… isn't stored`);
  }

  const { key } = campaign;
  const current = await getCampaign(db, key);
  if ((current?.revision ?? null) !== expectedRevision) return "conflict";
  if (previewCampaignImport(current, campaign).result === "unchanged") return "unchanged";
  try {
    if (expectedRevision === null) {
      await insertCampaign(db, importedCampaign(null, campaign, by, now), "import", by, now);
    } else {
      await change(db, key, expectedRevision, "import", by, now, (latest) =>
        importedCampaign(latest, campaign, by, now),
      );
    }
    return "imported";
  } catch (err) {
    // Someone saved it between our read and the write.
    if (err instanceof CampaignError && ["conflict", "key-taken"].includes(err.code)) {
      return "conflict";
    }
    throw err;
  }
}
