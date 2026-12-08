import { CAMPAIGN_KEY_MAX_LENGTH, campaignKeySchema, type Campaign } from "./schemas";

export type CampaignState = "draft" | "scheduled" | "active" | "expired" | "archived";

type StateFields = Pick<Campaign, "status" | "archivedAt" | "validFrom" | "validUntil">;

/** Where a campaign stands at `now`. Only `active` campaigns set the flag and show their box. */
export function getCampaignState(campaign: StateFields, now: Date = new Date()): CampaignState {
  if (campaign.archivedAt) return "archived";
  if (campaign.status === "draft") return "draft";
  if (campaign.validFrom && now < campaign.validFrom) return "scheduled";
  if (campaign.validUntil && now >= campaign.validUntil) return "expired";
  return "active";
}

/** The campaign key in a URL or form, lowercased, or undefined when it can't be a key. */
export function normalizeCampaignKey(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const parsed = campaignKeySchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** A key from outside, safe to write to a log: allowed characters only, truncated. */
export function keyForLog(raw: unknown): string {
  const text = typeof raw === "string" ? raw : String(raw);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "?")
    .slice(0, CAMPAIGN_KEY_MAX_LENGTH);
}

/**
 * The live campaign for a key from a list that may be cached, checking the validity window again
 * at `now` so a campaign that expired since the list was loaded no longer counts.
 */
export function findLiveCampaign<T extends StateFields & { key: string }>(
  campaigns: readonly T[],
  rawKey: unknown,
  now: Date = new Date(),
): T | undefined {
  const key = normalizeCampaignKey(rawKey);
  if (!key) return undefined;
  const campaign = campaigns.find((c) => c.key === key);
  return campaign && getCampaignState(campaign, now) === "active" ? campaign : undefined;
}
