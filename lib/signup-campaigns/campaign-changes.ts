import {
  campaignInputSchema,
  campaignSchema,
  newCampaignSchema,
  type Campaign,
  type CampaignChangeType,
  type CampaignInput,
  type CampaignRevision,
  type ChangedBy,
  type ExportedCampaign,
  type NewCampaign,
} from "./schemas";
import { importedFields } from "./transfer";

// The rules for changing a campaign, without a database: each function returns the campaign as it
// should be stored after the change, or throws a CampaignError. admin-queries.ts does the writes.

export type CampaignErrorCode =
  | "not-found"
  | "conflict"
  | "key-taken"
  | "archived"
  | "not-archived"
  | "unknown-image";

export class CampaignError extends Error {
  constructor(
    public readonly code: CampaignErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CampaignError";
  }
}

/**
 * Removes properties set to `undefined`, also in nested objects. Forms and tRPC inputs often carry
 * optional fields that way, and MongoDB would store them as null, which hides a campaign from
 * getLiveCampaigns and fails the schema when it is read back.
 */
export function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutUndefined) as T;
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, withoutUndefined(v)]),
  ) as T;
}

/** Revision 1 of a new campaign. */
export function newCampaign(input: NewCampaign, by: ChangedBy, now: Date): Campaign {
  return withoutUndefined(
    campaignSchema.parse({
      ...newCampaignSchema.parse(input),
      revision: 1,
      createdAt: now,
      createdBy: by,
      updatedAt: now,
      updatedBy: by,
    }),
  );
}

function checkRevision(current: Campaign, expectedRevision: number) {
  if (current.revision !== expectedRevision) {
    throw new CampaignError(
      "conflict",
      `The campaign changed since revision ${expectedRevision}; reload it`,
    );
  }
}

/** The next revision: `changed` on top of `current`, keeping what never changes. */
function nextRevision(current: Campaign, changed: Campaign, by: ChangedBy, now: Date): Campaign {
  return withoutUndefined(
    campaignSchema.parse({
      ...changed,
      key: current.key,
      createdAt: current.createdAt,
      createdBy: current.createdBy,
      revision: current.revision + 1,
      updatedAt: now,
      updatedBy: by,
    }),
  );
}

/** Replaces the editable fields. Validity left out of `input` is cleared; notes and content default. */
export function updatedCampaign(
  current: Campaign,
  expectedRevision: number,
  input: CampaignInput,
  by: ChangedBy,
  now: Date,
): Campaign {
  const fields = campaignInputSchema.parse(input);
  checkRevision(current, expectedRevision);
  if (current.archivedAt) {
    throw new CampaignError("archived", "Restore the campaign before editing it");
  }
  const changed: Campaign = { ...current, ...fields };
  if (!fields.validFrom) delete changed.validFrom;
  if (!fields.validUntil) delete changed.validUntil;
  return nextRevision(current, changed, by, now);
}

export function archivedCampaign(
  current: Campaign,
  expectedRevision: number,
  by: ChangedBy,
  now: Date,
): Campaign {
  checkRevision(current, expectedRevision);
  if (current.archivedAt) throw new CampaignError("archived", "The campaign is already archived");
  return nextRevision(current, { ...current, archivedAt: now, archivedBy: by }, by, now);
}

/** Brings an archived campaign back as a draft, so it goes live only when someone activates it again. */
export function restoredCampaign(
  current: Campaign,
  expectedRevision: number,
  by: ChangedBy,
  now: Date,
): Campaign {
  checkRevision(current, expectedRevision);
  if (!current.archivedAt) throw new CampaignError("not-archived", "The campaign is not archived");
  const changed: Campaign = { ...current, status: "draft" };
  delete changed.archivedAt;
  delete changed.archivedBy;
  return nextRevision(current, changed, by, now);
}

/**
 * An earlier version's name, notes, dates and welcome box as the next revision. The status stays,
 * so restoring an old text doesn't activate a campaign or set it back to draft.
 */
export function campaignWithOldVersion(
  current: Campaign,
  expectedRevision: number,
  old: Campaign,
  by: ChangedBy,
  now: Date,
): Campaign {
  const { label, internalNotes, validFrom, validUntil, content } = old;
  const input = { label, internalNotes, validFrom, validUntil, content, status: current.status };
  return updatedCampaign(current, expectedRevision, input, by, now);
}

/**
 * The campaign as an import file has it: revision 1 when there is none yet, otherwise the next
 * revision. Unlike an edit, it may also archive a campaign or bring an archived one back, with the
 * status in the file.
 */
export function importedCampaign(
  current: Campaign | null,
  incoming: ExportedCampaign,
  by: ChangedBy,
  now: Date,
): Campaign {
  const fields = importedFields(incoming);
  const changed: Campaign = current
    ? { ...current, ...fields }
    : newCampaign({ ...fields, key: incoming.key }, by, now);
  if (!incoming.archived) {
    delete changed.archivedAt;
    delete changed.archivedBy;
  } else if (!changed.archivedAt) {
    changed.archivedAt = now;
    changed.archivedBy = by;
  }
  return current ? nextRevision(current, changed, by, now) : changed;
}

/** The append-only record of a change: the campaign as it was stored after it. */
export function revisionOf(
  campaign: Campaign,
  changeType: CampaignChangeType,
  by: ChangedBy,
  at: Date,
  restoredRevision?: number,
): CampaignRevision {
  return {
    campaignKey: campaign.key,
    revision: campaign.revision,
    changeType,
    ...(restoredRevision && { restoredRevision }),
    snapshot: campaign,
    changedBy: by,
    changedAt: at,
  };
}
