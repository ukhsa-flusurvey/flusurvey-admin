import { formatCampaignTime } from "./display";
import {
  CAMPAIGN_EXPORT_FORMAT,
  campaignExportSchema,
  type Campaign,
  type CampaignExport,
  type CampaignInput,
  type ExportedCampaign,
  type ExportedImage,
} from "./schemas";

// Moving campaigns between environments in one JSON file, without a database: a campaign as the
// file has it, reading a file, and what an import would change. admin-queries.ts reads and writes.

/**
 * Largest export file the browser reads for an import, about 500 images of the largest size. The
 * file is sent in pieces, so this isn't the request limit (Next.js passes 10 MB through `proxy.ts`).
 */
export const CAMPAIGN_IMPORT_MAX_FILE_BYTES = 200 * 1024 * 1024;

/** How many campaigns (without images) one preview request carries. */
export const IMPORT_BATCH = 50;

/** `list` in pieces of at most `size`. */
export function inBatches<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );
}

/** The images of `campaign` an import request must carry: those the server hasn't `stored` yet. */
export function imagesToSend(
  file: CampaignExport,
  campaign: ExportedCampaign,
  stored: ReadonlySet<string>,
): ExportedImage[] {
  const needed = new Set(campaignImageIds([campaign]).filter((id) => !stored.has(id)));
  return file.images.filter((img) => needed.has(img.id));
}

/** A campaign as an export file has it: its current state, without revision or who changed it. */
export function toExportedCampaign(campaign: Campaign): ExportedCampaign {
  const { key, label, internalNotes, status, archivedAt, validFrom, validUntil, content } =
    campaign;
  return {
    key,
    label,
    internalNotes,
    status,
    archived: !!archivedAt,
    ...(validFrom && { validFrom: validFrom.toISOString() }),
    ...(validUntil && { validUntil: validUntil.toISOString() }),
    content,
  };
}

/** The editable fields of a campaign from a file. */
export function importedFields(incoming: ExportedCampaign): CampaignInput {
  const { label, internalNotes, status, validFrom, validUntil, content } = incoming;
  return {
    label,
    internalNotes,
    status,
    validFrom: validFrom ? new Date(validFrom) : undefined,
    validUntil: validUntil ? new Date(validUntil) : undefined,
    content,
  };
}

/** The IDs of the images the campaigns' welcome boxes show, each once. */
export function campaignImageIds(campaigns: Array<Pick<Campaign, "content">>): string[] {
  const boxes = campaigns.flatMap((c) => Object.values(c.content));
  return [...new Set(boxes.flatMap((box) => (box.imageId ? [box.imageId] : [])))];
}

/** Reads an export file's text, with a message an editor can act on when it isn't one. */
export function parseCampaignExport(
  text: string,
): { file: CampaignExport; error?: never } | { file?: never; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: "This isn't a campaigns export: the file isn't valid JSON" };
  }
  const { format, version } = (json ?? {}) as { format?: unknown; version?: unknown };
  if (format !== CAMPAIGN_EXPORT_FORMAT) {
    return { error: "This isn't a campaigns export. Choose a file made with Export campaigns" };
  }
  if (version !== 1) {
    return { error: `This admin can't read version ${String(version)} of the export format` };
  }
  const parsed = campaignExportSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.length ? ` (${issue.path.join(".")})` : "";
    return { error: `The file has a mistake: ${issue.message}${where}` };
  }
  return { file: parsed.data };
}

/** One difference between two states of a campaign; a side is missing when it has no value. */
export interface CampaignDifference {
  field: string;
  /** `text` is long and may have several lines; an `image` is its ID. */
  kind: "value" | "text" | "image";
  before?: string;
  after?: string;
}

/** A campaign's fields as an editor reads them, in the order to show them. */
function displayFields(c: ExportedCampaign): Map<string, Omit<CampaignDifference, "field">> {
  const fields = new Map<string, Omit<CampaignDifference, "field">>();
  const add = (field: string, after: string | undefined, kind: CampaignDifference["kind"]) =>
    fields.set(field, { kind, after: after || undefined });
  const time = (iso: string | undefined) => {
    if (!iso) return undefined;
    // The admin only sets whole minutes; a file may not, and then the seconds must show.
    const seconds = (Date.parse(iso) % 60_000) / 1000;
    return `${formatCampaignTime(new Date(iso))}${seconds ? ` and ${seconds} s` : ""} UK time`;
  };

  add("Name", c.label, "value");
  add("Status", c.status === "active" ? "Active" : "Draft", "value");
  add("Archived", c.archived ? "Yes" : "No", "value");
  add("Starts", time(c.validFrom), "value");
  add("Ends", time(c.validUntil), "value");
  add("Notes", c.internalNotes, "text");
  for (const locale of Object.keys(c.content).sort()) {
    const box = c.content[locale];
    const name = `Welcome box (${locale})`;
    add(`${name}: language`, box.lang, "value");
    add(`${name}: headline`, box.headline, "value");
    add(`${name}: message`, box.bodyMarkdown, "text");
    add(`${name}: image`, box.imageId, "image");
    add(`${name}: alt text`, box.imageAlt, "value");
    if (box.imageId) {
      add(`${name}: image fit`, box.imageFit === "contain" ? "Whole" : "Filled", "value");
    }
  }
  return fields;
}

/** What differs between two states of a campaign, in words for the editor. */
export function campaignDifferences(
  before: ExportedCampaign,
  after: ExportedCampaign,
): CampaignDifference[] {
  const from = displayFields(before);
  const to = displayFields(after);
  return [...new Set([...from.keys(), ...to.keys()])].flatMap((field) => {
    const a = from.get(field);
    const b = to.get(field);
    if (a?.after === b?.after) return [];
    return [{ field, kind: (b ?? a)!.kind, before: a?.after, after: b?.after }];
  });
}

/** What restoring an earlier version would change; the status and archiving stay as they are. */
export function restoreDifferences(current: Campaign, old: Campaign): CampaignDifference[] {
  const { status, archivedAt } = current;
  return campaignDifferences(
    toExportedCampaign(current),
    toExportedCampaign({ ...old, status, archivedAt }),
  );
}

/** What importing one campaign would do. */
export interface CampaignImportPreview {
  key: string;
  result: "new" | "changed" | "unchanged";
  /** The stored campaign's revision, which the import must still find; null when there is none. */
  currentRevision: number | null;
  differences: CampaignDifference[];
}

export function previewCampaignImport(
  current: Campaign | null | undefined,
  incoming: ExportedCampaign,
): CampaignImportPreview {
  if (!current) {
    return { key: incoming.key, result: "new", currentRevision: null, differences: [] };
  }
  const differences = campaignDifferences(toExportedCampaign(current), incoming);
  return {
    key: incoming.key,
    result: differences.length ? "changed" : "unchanged",
    currentRevision: current.revision,
    differences,
  };
}

export interface DiffLine {
  type: "same" | "removed" | "added";
  text: string;
}

/** A line-by-line diff of two texts (longest common subsequence). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  // common[i][j]: how many lines a[i..] and b[j..] have in common, in order.
  const common = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] =
        a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ type: "same", text: a[i] });
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) {
      lines.push({ type: "removed", text: a[i++] });
    } else {
      lines.push({ type: "added", text: b[j++] });
    }
  }
  return lines;
}
