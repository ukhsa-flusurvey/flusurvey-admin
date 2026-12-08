import "server-only";

import type { Binary, Collection, Db } from "mongodb";
import type { Campaign, CampaignImageInfo, CampaignRevision, CampaignImageType } from "./schemas";
import { imageIdSchema } from "./schemas";

export const SIGNUP_CAMPAIGN_COLLECTIONS = {
  campaigns: "campaigns",
  revisions: "campaign_revisions",
  images: "campaign_images",
} as const;

export type CampaignImageDoc = CampaignImageInfo & { data: Binary };

export const campaignsCollection = (db: Db): Collection<Campaign> =>
  db.collection<Campaign>(SIGNUP_CAMPAIGN_COLLECTIONS.campaigns);
export const campaignRevisionsCollection = (db: Db): Collection<CampaignRevision> =>
  db.collection<CampaignRevision>(SIGNUP_CAMPAIGN_COLLECTIONS.revisions);
export const campaignImagesCollection = (db: Db): Collection<CampaignImageDoc> =>
  db.collection<CampaignImageDoc>(SIGNUP_CAMPAIGN_COLLECTIONS.images);

/** What the webapp's signup page reads of a live campaign. */
export type LiveCampaign = Pick<
  Campaign,
  "key" | "status" | "validFrom" | "validUntil" | "content"
>;

/**
 * Campaigns that are active at `now`: not a draft, not archived, inside their validity window.
 * The webapp runs the same query with its own code; this copy shows what the contract means and
 * lets the integration tests check that the admin's writes produce documents it finds.
 */
export async function getLiveCampaigns(db: Db, now: Date = new Date()): Promise<LiveCampaign[]> {
  return campaignsCollection(db)
    .find(
      {
        status: "active",
        archivedAt: { $exists: false },
        $and: [
          { $or: [{ validFrom: { $exists: false } }, { validFrom: { $lte: now } }] },
          { $or: [{ validUntil: { $exists: false } }, { validUntil: { $gt: now } }] },
        ],
      },
      { projection: { _id: 0, key: 1, status: 1, validFrom: 1, validUntil: 1, content: 1 } },
    )
    .toArray();
}

/** An image's bytes by its sha256 ID, or null when the ID is malformed or unknown. */
export async function getCampaignImage(
  db: Db,
  id: string,
): Promise<{ mimeType: CampaignImageType; data: Buffer } | null> {
  if (!imageIdSchema.safeParse(id).success) return null;
  const doc = await campaignImagesCollection(db).findOne(
    { _id: id },
    { projection: { mimeType: 1, data: 1 } },
  );
  if (!doc) return null;
  return { mimeType: doc.mimeType, data: Buffer.from(doc.data.buffer) };
}
