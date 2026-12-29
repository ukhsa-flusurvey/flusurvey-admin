import { formatDistance } from "date-fns";
import { getCampaignState, type CampaignState } from "./model";
import { CAMPAIGN_KEY_MAX_LENGTH, type Campaign } from "./schemas";

// How the admin shows campaigns: times in UK time whatever the editor's browser is set to, the
// state in words, the signup link, a key suggested from the label, and what a revision changed.

/** Campaign times are entered and shown in the study's time zone. */
export const CAMPAIGN_TIME_ZONE = "Europe/London";
export const CAMPAIGN_TIME_ZONE_LABEL = "UK time";

const partsFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CAMPAIGN_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function zoneParts(instant: Date) {
  const parts = Object.fromEntries(
    partsFormat.formatToParts(instant).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** How far the time zone is ahead of UTC at `instant`, in milliseconds. */
function zoneOffset(instant: number): number {
  const p = zoneParts(new Date(instant));
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(instant / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The instant of a UK date (`yyyy-mm-dd`) and time (`HH:mm`); undefined when the date is empty.
 * Invalid (NaN) for nonsense, and for a time the clocks skip in spring (such as 01:30 on the last
 * Sunday of March), so the form can refuse it instead of saving another time.
 */
export function zonedToInstant(date: string, time: string): Date | undefined {
  if (!date) return undefined;
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time || "00:00");
  if (!d || !t) return new Date(NaN);
  const wall = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  // Twice, so a time near a clock change uses the offset in force at that time.
  let instant = wall - zoneOffset(wall);
  instant = wall - zoneOffset(instant);
  const back = instantToZoned(new Date(instant));
  if (back.date !== date || back.time !== (time || "00:00")) return new Date(NaN);
  return new Date(instant);
}

/** A UK calendar date (`yyyy-mm-dd`) moved by days or months; the end of a shorter month when needed. */
export function addToUkDate(date: string, add: { days?: number; months?: number }): string {
  const [y, m, d] = date.split("-").map(Number);
  const months = add.months ?? 0;
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  const moved = new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay) + (add.days ?? 0)));
  return moved.toISOString().slice(0, 10);
}

/** A date as UK date (`yyyy-mm-dd`) and time (`HH:mm`); empty strings for no date. */
export function instantToZoned(instant: Date | undefined): { date: string; time: string } {
  if (!instant) return { date: "", time: "" };
  const p = zoneParts(instant);
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  };
}

const displayFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CAMPAIGN_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Such as "31 Jan 2027, 18:00", in UK time. */
export const formatCampaignTime = (d: Date) => displayFormat.format(d);

/** Such as "in 7 weeks" or "3 days ago". */
export const relativeTime = (d: Date, now: Date = new Date()) =>
  formatDistance(d, now, { addSuffix: true });

/** What a campaign's state means right now, as a short headline and a sentence. */
export function describeCampaignState(
  campaign: Pick<Campaign, "status" | "archivedAt" | "archivedBy" | "validFrom" | "validUntil">,
  now: Date = new Date(),
): { state: CampaignState; headline: string; detail: string } {
  const state = getCampaignState(campaign, now);
  const at = (d: Date) =>
    `${formatCampaignTime(d)} ${CAMPAIGN_TIME_ZONE_LABEL} (${relativeTime(d, now)})`;
  const end = campaign.validUntil ? `Ends ${at(campaign.validUntil)}.` : "No end date.";
  switch (state) {
    case "archived":
      return {
        state,
        headline: "Archived",
        detail: `Archived ${formatCampaignTime(campaign.archivedAt!)}${campaign.archivedBy?.email ? ` by ${campaign.archivedBy.email}` : ""}. Signups through its link don't get the flag. Restore it to use it again.`,
      };
    case "draft":
      return {
        state,
        headline: "Draft",
        detail: "Not used at signup yet. Activate it to go live within its dates.",
      };
    case "scheduled":
      return {
        state,
        headline: "Scheduled",
        detail: `Goes live ${at(campaign.validFrom!)}. ${end}`,
      };
    case "expired":
      return {
        state,
        headline: "Expired",
        detail: `Ended ${at(campaign.validUntil!)}. Signups through its link no longer get the flag.`,
      };
    case "active":
      return {
        state,
        headline: "Live",
        detail: `Accounts that sign up through its link get the flag. ${end}`,
      };
  }
}

/** The link participants sign up through, such as https://flusurvey.net/et/winter-fair-26. */
export const signupLink = (webappUrl: string, key: string) =>
  `${webappUrl.replace(/\/+$/, "")}/et/${key}`;

/** A link without its protocol, for showing. */
export const displayLink = (link: string) => link.replace(/^https?:\/\//, "");

/** A campaign key suggested from its label: "Winter Fair 2026!" becomes "winter-fair-2026". */
export function suggestKey(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, CAMPAIGN_KEY_MAX_LENGTH)
    .replace(/-+$/, "");
}

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const FIELDS: Array<[keyof Campaign, string]> = [
  ["label", "name"],
  ["status", "status"],
  ["validFrom", "start date"],
  ["validUntil", "end date"],
  ["internalNotes", "notes"],
  ["content", "welcome box"],
];

/** The fields a revision changed compared with the one before, in words. */
export function changedFields(before: Campaign | undefined, after: Campaign): string[] {
  if (!before) return [];
  const changed = FIELDS.filter(([field]) => !sameValue(before[field], after[field])).map(
    ([, name]) => name,
  );
  // Whether it is archived, not when: an import can change this together with other fields.
  if (!before.archivedAt !== !after.archivedAt) changed.push("archive state");
  return changed;
}

/**
 * The revision before the one at `index` in a newest-first list. Undefined for the first one, and
 * when it is missing (see "Data" in the README), so its changes aren't put on the next editor.
 */
export function previousRevision<T extends { revision: number }>(
  revisions: T[],
  index: number,
): T | undefined {
  const before = revisions[index + 1];
  return before && before.revision === revisions[index].revision - 1 ? before : undefined;
}
