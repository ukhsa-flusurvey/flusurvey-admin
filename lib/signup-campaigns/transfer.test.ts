import { describe, expect, it } from "vitest";
import { newCampaign } from "./campaign-changes";
import { CAMPAIGN_EXPORT_FORMAT, type CampaignExport } from "./schemas";
import {
  campaignDifferences,
  campaignImageIds,
  diffLines,
  imagesToSend,
  inBatches,
  parseCampaignExport,
  previewCampaignImport,
  restoreDifferences,
  toExportedCampaign,
} from "./transfer";

const alice = { id: "u1", email: "alice@example.com" };
const t0 = new Date("2026-12-01T10:00:00Z");
const imageId = "a".repeat(64);

const campaign = newCampaign(
  {
    key: "winter-fair",
    label: "Winter fair",
    internalNotes: "Posters",
    status: "active",
    validUntil: new Date("2027-01-31T18:00:00Z"),
    content: {
      en: { lang: "en", bodyMarkdown: "## Hello\n\nWelcome", imageId, imageAlt: "Logo" },
    },
  },
  alice,
  t0,
);
const exported = toExportedCampaign(campaign);

describe("toExportedCampaign", () => {
  it("keeps what an editor sets and leaves out revision and people", () => {
    expect(exported).toEqual({
      key: "winter-fair",
      label: "Winter fair",
      internalNotes: "Posters",
      status: "active",
      archived: false,
      validUntil: "2027-01-31T18:00:00.000Z",
      content: campaign.content,
    });
    expect(JSON.stringify(exported)).not.toContain("alice");
  });
});

describe("campaignImageIds", () => {
  it("names each image once", () => {
    expect(campaignImageIds([campaign, campaign])).toEqual([imageId]);
  });
});

describe("parseCampaignExport", () => {
  const file = {
    format: CAMPAIGN_EXPORT_FORMAT,
    version: 1,
    exportedAt: t0.toISOString(),
    campaigns: [exported],
    images: [{ id: imageId, mimeType: "image/png", dataBase64: "iVBORw0KGgo=" }],
  };

  it("reads an export", () => {
    expect(parseCampaignExport(JSON.stringify(file))).toEqual({ file });
  });

  it.each([
    ["not JSON", "{", /valid JSON/],
    ["null", "null", /isn't a campaigns export/],
    ["another file", '{"name":"survey"}', /isn't a campaigns export/],
    ["a later version", JSON.stringify({ ...file, version: 2 }), /version 2/],
    ["a missing image", JSON.stringify({ ...file, images: [] }), /missing from the file/],
  ])("explains %s", (_name, text, message) => {
    expect(parseCampaignExport(text).error).toMatch(message);
  });
});

describe("previewCampaignImport", () => {
  it("tells new, changed and unchanged campaigns apart", () => {
    expect(previewCampaignImport(null, exported)).toEqual({
      key: "winter-fair",
      result: "new",
      currentRevision: null,
      differences: [],
    });
    expect(previewCampaignImport(campaign, exported)).toMatchObject({
      result: "unchanged",
      currentRevision: 1,
    });
    expect(previewCampaignImport(campaign, { ...exported, label: "Fair" })).toEqual({
      key: "winter-fair",
      result: "changed",
      currentRevision: 1,
      differences: [{ field: "Name", kind: "value", before: "Winter fair", after: "Fair" }],
    });
  });

  it("ignores the order of properties and how a time is written", () => {
    const { imageAlt, bodyMarkdown, lang } = exported.content.en;
    expect(
      previewCampaignImport(campaign, {
        ...exported,
        validUntil: "2027-01-31T18:00:00Z",
        content: { en: { imageAlt, imageId, bodyMarkdown, lang, imageFit: "cover" } },
      }).result,
    ).toBe("unchanged");
  });
});

describe("campaignDifferences", () => {
  it("names added, removed and changed fields", () => {
    const after = {
      ...exported,
      archived: true,
      validFrom: "2027-01-01T00:00:00.000Z",
      validUntil: undefined,
      content: { en: { lang: "en", bodyMarkdown: "Welcome" } },
    };
    expect(campaignDifferences(exported, after)).toEqual([
      { field: "Archived", kind: "value", before: "No", after: "Yes" },
      { field: "Starts", kind: "value", before: undefined, after: "1 Jan 2027, 00:00 UK time" },
      { field: "Ends", kind: "value", before: "31 Jan 2027, 18:00 UK time", after: undefined },
      {
        field: "Welcome box (en): message",
        kind: "text",
        before: "## Hello\n\nWelcome",
        after: "Welcome",
      },
      { field: "Welcome box (en): image", kind: "image", before: imageId, after: undefined },
      { field: "Welcome box (en): alt text", kind: "value", before: "Logo", after: undefined },
      { field: "Welcome box (en): image fit", kind: "value", before: "Filled", after: undefined },
    ]);
  });

  it("shows times that differ by less than a minute", () => {
    const [ends] = campaignDifferences(exported, {
      ...exported,
      validUntil: "2027-01-31T18:00:59.000Z",
    });
    expect(ends.after).toBe("31 Jan 2027, 18:00 and 59 s UK time");
  });
});

describe("inBatches", () => {
  it("splits a list into pieces of at most the size", () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([], 2)).toEqual([]);
  });
});

describe("imagesToSend", () => {
  it("sends the campaign's images the server doesn't have yet", () => {
    const image = { id: imageId, mimeType: "image/png" as const, dataBase64: "iVBORw0KGgo=" };
    const other = {
      id: "b".repeat(64),
      mimeType: "image/png" as const,
      dataBase64: "iVBORw0KGgo=",
    };
    const file: CampaignExport = {
      format: CAMPAIGN_EXPORT_FORMAT,
      version: 1,
      exportedAt: t0.toISOString(),
      campaigns: [exported],
      images: [other, image],
    };
    expect(imagesToSend(file, exported, new Set())).toEqual([image]);
    expect(imagesToSend(file, exported, new Set([imageId]))).toEqual([]);
    expect(imagesToSend(file, { ...exported, content: {} }, new Set())).toEqual([]);
  });
});

describe("diffLines", () => {
  it("keeps common lines and marks the others", () => {
    expect(diffLines("one\ntwo\nthree", "one\n2\nthree\nfour")).toEqual([
      { type: "same", text: "one" },
      { type: "removed", text: "two" },
      { type: "added", text: "2" },
      { type: "same", text: "three" },
      { type: "added", text: "four" },
    ]);
  });

  it("handles an empty side", () => {
    expect(diffLines("", "new")).toEqual([{ type: "added", text: "new" }]);
    expect(diffLines("old", "")).toEqual([{ type: "removed", text: "old" }]);
  });
});

describe("restoreDifferences", () => {
  it("leaves out the status and archiving, which a restore keeps", () => {
    const old = { ...campaign, status: "draft" as const, label: "Fair", archivedAt: t0 };
    expect(restoreDifferences(campaign, old)).toEqual([
      { field: "Name", kind: "value", before: "Winter fair", after: "Fair" },
    ]);
  });
});
