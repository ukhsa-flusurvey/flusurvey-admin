import type { Campaign } from "./schemas";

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
