import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_EXPORT_FORMAT,
  campaignExportSchema,
  campaignKeySchema,
  campaignLocaleContentSchema,
  newCampaignSchema,
} from "./schemas";

const imageId = "a".repeat(64);

describe("campaignKeySchema", () => {
  it("accepts the existing hardcoded keys", () => {
    for (const key of ["vfp25", "share-with-friends", "on-route26", "ah1", "govuk"]) {
      expect(campaignKeySchema.parse(key)).toBe(key);
    }
  });

  it("lowercases and trims", () => {
    expect(campaignKeySchema.parse(" NSL26 ")).toBe("nsl26");
  });

  it.each([
    "a",
    "with space",
    "double--dash",
    "-lead",
    "trail-",
    "ümlaut",
    "under_score",
    "x".repeat(41),
  ])("rejects %j", (key) => {
    expect(campaignKeySchema.safeParse(key).success).toBe(false);
  });
});

describe("campaignLocaleContentSchema", () => {
  const base = { lang: "en", headline: "Welcome", bodyMarkdown: "Hello" };

  it("accepts content without an image", () => {
    expect(campaignLocaleContentSchema.parse(base)).toEqual(base);
  });

  it("takes a message without a headline, and needs one or the other", () => {
    expect(
      campaignLocaleContentSchema.parse({ lang: "en", bodyMarkdown: "## Hi\n\nThere" }),
    ).toEqual({ lang: "en", bodyMarkdown: "## Hi\n\nThere" });
    expect(campaignLocaleContentSchema.safeParse({ ...base, bodyMarkdown: "" }).success).toBe(true);
    expect(
      campaignLocaleContentSchema.safeParse({ lang: "en", bodyMarkdown: " \n " }).success,
    ).toBe(false);
  });

  it("requires alt text with an image", () => {
    expect(campaignLocaleContentSchema.safeParse({ ...base, imageId }).success).toBe(false);
    expect(
      campaignLocaleContentSchema.safeParse({ ...base, imageId, imageAlt: "  " }).success,
    ).toBe(false);
    expect(
      campaignLocaleContentSchema.safeParse({ ...base, imageId, imageAlt: "Logo" }).success,
    ).toBe(true);
  });

  it("checks the language tag and image ID", () => {
    expect(campaignLocaleContentSchema.safeParse({ ...base, lang: "zh-HK" }).success).toBe(true);
    expect(campaignLocaleContentSchema.safeParse({ ...base, lang: "english!" }).success).toBe(
      false,
    );
    expect(
      campaignLocaleContentSchema.safeParse({ ...base, imageId: "abc", imageAlt: "x" }).success,
    ).toBe(false);
  });
});

describe("newCampaignSchema", () => {
  it("defaults notes and content", () => {
    expect(newCampaignSchema.parse({ key: "abc", label: "ABC", status: "draft" })).toEqual({
      key: "abc",
      label: "ABC",
      status: "draft",
      internalNotes: "",
      content: {},
    });
  });

  it("rejects a validity window that ends before it starts", () => {
    const result = newCampaignSchema.safeParse({
      key: "abc",
      label: "ABC",
      status: "active",
      validFrom: new Date("2027-02-01"),
      validUntil: new Date("2027-01-01"),
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown app locales", () => {
    const result = newCampaignSchema.safeParse({
      key: "abc",
      label: "ABC",
      status: "active",
      content: { English: { lang: "en", headline: "Hi", bodyMarkdown: "" } },
    });
    expect(result.success).toBe(false);
  });
});

describe("campaignExportSchema", () => {
  const file = {
    format: CAMPAIGN_EXPORT_FORMAT,
    version: 1,
    exportedAt: "2026-12-07T10:00:00.000Z",
    campaigns: [
      {
        key: "abc",
        label: "ABC",
        internalNotes: "",
        status: "active",
        archived: false,
        validUntil: "2027-01-01T00:00:00.000Z",
        content: {
          en: { lang: "en", headline: "Hi", bodyMarkdown: "", imageId, imageAlt: "Logo" },
        },
      },
    ],
    images: [{ id: imageId, mimeType: "image/png", dataBase64: "iVBORw0KGgo=" }],
  };

  it("accepts a complete file", () => {
    expect(campaignExportSchema.safeParse(file).success).toBe(true);
  });

  it("rejects a file whose campaign uses a missing image", () => {
    expect(campaignExportSchema.safeParse({ ...file, images: [] }).success).toBe(false);
  });

  it("rejects a validity window that ends before it starts", () => {
    const campaign = {
      ...file.campaigns[0],
      validFrom: "2027-01-03T00:00:00.000Z",
      validUntil: "2027-01-02T00:00:00.000Z",
    };
    expect(campaignExportSchema.safeParse({ ...file, campaigns: [campaign] }).success).toBe(false);
  });

  it("rejects duplicate keys", () => {
    expect(
      campaignExportSchema.safeParse({ ...file, campaigns: [file.campaigns[0], file.campaigns[0]] })
        .success,
    ).toBe(false);
  });

  it("rejects another format or version", () => {
    expect(campaignExportSchema.safeParse({ ...file, version: 2 }).success).toBe(false);
    expect(campaignExportSchema.safeParse({ ...file, format: "other" }).success).toBe(false);
  });
});
