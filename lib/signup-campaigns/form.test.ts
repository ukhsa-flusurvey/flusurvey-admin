import { describe, expect, it } from "vitest";
import {
  campaignDetailsFormSchema,
  campaignToDetailsForm,
  detailsFormToFields,
  emptyNewCampaignForm,
  emptyWelcomeBox,
  newCampaignFormSchema,
  welcomeBoxFormSchema,
  welcomeBoxMessage,
} from "./form";
import type { Campaign } from "./schemas";

const by = { id: "u1", email: "alice@example.com" };

describe("newCampaignFormSchema", () => {
  const valid = { ...emptyNewCampaignForm, key: "Winter-Fair", label: "Winter fair" };

  it("lowercases the key", () => {
    expect(newCampaignFormSchema.parse(valid).key).toBe("winter-fair");
  });

  it.each([["a"], ["two--dashes"], ["no spaces"], ["-edge"]])("refuses the key %s", (key) => {
    expect(newCampaignFormSchema.safeParse({ ...valid, key }).success).toBe(false);
  });

  it("needs a name", () => {
    expect(newCampaignFormSchema.safeParse({ ...valid, label: " " }).success).toBe(false);
  });
});

describe("campaignDetailsFormSchema", () => {
  const valid = {
    label: "Fair",
    internalNotes: "",
    startDate: "",
    startTime: "",
    endDate: "",
    endTime: "",
    boxes: { en: null },
  };

  it("accepts no dates", () => {
    expect(campaignDetailsFormSchema.safeParse(valid).success).toBe(true);
  });

  it("needs the end after the start", () => {
    const result = campaignDetailsFormSchema.safeParse({
      ...valid,
      startDate: "2026-12-02",
      startTime: "09:00",
      endDate: "2026-12-02",
      endTime: "08:00",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["endDate"]);
  });
});

describe("details form and campaign", () => {
  const campaign: Campaign = {
    key: "fair",
    label: "Fair",
    internalNotes: "notes",
    status: "active",
    validFrom: new Date("2026-07-01T08:00:00Z"),
    content: {},
    revision: 3,
    createdAt: new Date(),
    createdBy: by,
    updatedAt: new Date(),
    updatedBy: by,
  };

  it("fills the form in UK time and gives back the same fields", () => {
    const form = campaignToDetailsForm(campaign);
    expect(form).toMatchObject({
      startDate: "2026-07-01",
      startTime: "09:00",
      endDate: "",
      endTime: "",
    });
    expect(detailsFormToFields(campaignDetailsFormSchema.parse(form))).toEqual({
      label: "Fair",
      internalNotes: "notes",
      validFrom: campaign.validFrom,
      validUntil: undefined,
      content: {},
    });
  });
});

describe("welcome boxes in the details form", () => {
  const photo = "a".repeat(64);
  const stored = {
    lang: "en",
    bodyMarkdown: "## Welcome\n\nHi **there**",
    imageId: photo,
    imageAlt: "A stand",
  };
  const withBox = (): Campaign => ({
    ...base(),
    content: { en: stored, cy: { lang: "cy", headline: "Croeso", bodyMarkdown: "" } },
  });
  const save = (c: Campaign, change: (f: ReturnType<typeof campaignToDetailsForm>) => void) => {
    const form = campaignToDetailsForm(c);
    change(form);
    return detailsFormToFields(campaignDetailsFormSchema.parse(form), c).content;
  };

  it("fills in the box of each webapp locale, or null", () => {
    expect(campaignToDetailsForm(base()).boxes).toEqual({ en: null });
    expect(campaignToDetailsForm(withBox()).boxes.en).toEqual({
      ...stored,
      imageFit: "cover",
    });
  });

  it("keeps an unchanged box exactly as stored, and boxes of other locales", () => {
    const content = save(withBox(), () => {});
    expect(content).toEqual(withBox().content);
    // No imageFit added to a box that had none.
    expect(content.en).not.toHaveProperty("imageFit");
  });

  it("stores a changed box", () => {
    const content = save(withBox(), (f) => {
      f.boxes.en!.bodyMarkdown = "Hello";
      f.boxes.en!.imageFit = "contain";
    });
    expect(content.en).toEqual({ ...stored, bodyMarkdown: "Hello", imageFit: "contain" });
    expect(content.cy).toEqual(withBox().content.cy);
  });

  it("drops the alt text and fit along with the image", () => {
    const content = save(withBox(), (f) => {
      f.boxes.en!.imageId = "";
    });
    expect(content.en).toEqual({ lang: "en", bodyMarkdown: stored.bodyMarkdown });
  });

  it("adds and removes a box", () => {
    const added = save(base(), (f) => {
      f.boxes.en = { ...emptyWelcomeBox("en"), bodyMarkdown: "New" };
    });
    expect(added).toEqual({ en: { lang: "en", bodyMarkdown: "New" } });
    const removed = save(withBox(), (f) => {
      f.boxes.en = null;
    });
    expect(removed).toEqual({ cy: withBox().content.cy });
  });

  describe("a headline from before CAMP-16", () => {
    const legacy = (): Campaign => ({
      ...base(),
      content: { en: { lang: "en", headline: "Welcome *all* <b>", bodyMarkdown: "Hi" } },
    });

    it("opens as the message's first heading, escaped", () => {
      expect(campaignToDetailsForm(legacy()).boxes.en?.bodyMarkdown).toBe(
        "## Welcome \\*all\\* \\<b\\>\n\nHi",
      );
      expect(welcomeBoxMessage({ headline: "Hello", bodyMarkdown: " " })).toBe("## Hello");
      expect(welcomeBoxMessage({ bodyMarkdown: "Hi" })).toBe("Hi");
    });

    it("stays stored while the box is unchanged, and goes once it is edited", () => {
      expect(save(legacy(), () => {})).toEqual(legacy().content);
      const edited = save(legacy(), (f) => {
        f.boxes.en!.bodyMarkdown += " there";
      });
      expect(edited.en).toEqual({
        lang: "en",
        bodyMarkdown: "## Welcome \\*all\\* \\<b\\>\n\nHi there",
      });
    });
  });
});

describe("welcomeBoxFormSchema", () => {
  const box = { ...emptyWelcomeBox("en"), bodyMarkdown: "Hi" };

  it("needs alt text with an image only", () => {
    expect(welcomeBoxFormSchema.safeParse(box).success).toBe(true);
    const result = welcomeBoxFormSchema.safeParse({ ...box, imageId: "a".repeat(64) });
    expect(result.error?.issues[0].path).toEqual(["imageAlt"]);
    expect(
      welcomeBoxFormSchema.safeParse({ ...box, imageId: "a".repeat(64), imageAlt: "Logo" }).success,
    ).toBe(true);
  });

  it("needs a message and a language tag", () => {
    expect(welcomeBoxFormSchema.safeParse({ ...box, bodyMarkdown: " \n" }).success).toBe(false);
    expect(welcomeBoxFormSchema.safeParse({ ...box, lang: "english" }).success).toBe(false);
    expect(welcomeBoxFormSchema.safeParse({ ...box, lang: "zh-HK" }).success).toBe(true);
  });
});

describe("detailsFormToFields keeps dates the editor didn't change", () => {
  it("keeps the stored instant, seconds and the first of a repeated hour included", () => {
    // 00:30 UTC on 31 Oct 2027 is the first 01:30 in the UK that day (BST); seconds set too.
    const stored = {
      validFrom: new Date("2027-10-31T00:30:15Z"),
      validUntil: undefined,
      content: {},
    };
    const form = campaignToDetailsForm({ ...base(), ...stored });
    const fields = detailsFormToFields(
      campaignDetailsFormSchema.parse({ ...form, internalNotes: "new" }),
      stored,
    );
    expect(fields.validFrom).toBe(stored.validFrom);
  });

  it("converts a date the editor changed", () => {
    const stored = {
      validFrom: new Date("2027-10-31T00:30:00Z"),
      validUntil: undefined,
      content: {},
    };
    const form = { ...campaignToDetailsForm({ ...base(), ...stored }), startTime: "09:00" };
    expect(
      detailsFormToFields(campaignDetailsFormSchema.parse(form), stored).validFrom?.toISOString(),
    ).toBe("2027-10-31T09:00:00.000Z");
  });

  it("refuses a start in the spring gap", () => {
    const form = { ...campaignToDetailsForm(base()), startDate: "2027-03-28", startTime: "01:30" };
    expect(campaignDetailsFormSchema.safeParse(form).success).toBe(false);
  });
});

function base(): Campaign {
  const by = { id: "u1", email: "a@example.com" };
  return {
    key: "fair",
    label: "Fair",
    internalNotes: "",
    status: "draft",
    content: {},
    revision: 1,
    createdAt: new Date(0),
    createdBy: by,
    updatedAt: new Date(0),
    updatedBy: by,
  };
}
