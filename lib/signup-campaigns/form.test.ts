import { describe, expect, it } from "vitest";
import {
  campaignDetailsFormSchema,
  campaignToDetailsForm,
  detailsFormToFields,
  emptyNewCampaignForm,
  newCampaignFormSchema,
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
    });
  });
});

describe("detailsFormToFields keeps dates the editor didn't change", () => {
  it("keeps the stored instant, seconds and the first of a repeated hour included", () => {
    // 00:30 UTC on 31 Oct 2027 is the first 01:30 in the UK that day (BST); seconds set too.
    const stored = { validFrom: new Date("2027-10-31T00:30:15Z"), validUntil: undefined };
    const form = campaignToDetailsForm({ ...base(), ...stored });
    const fields = detailsFormToFields(
      campaignDetailsFormSchema.parse({ ...form, internalNotes: "new" }),
      stored,
    );
    expect(fields.validFrom).toBe(stored.validFrom);
  });

  it("converts a date the editor changed", () => {
    const stored = { validFrom: new Date("2027-10-31T00:30:00Z"), validUntil: undefined };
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
