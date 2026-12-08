import { describe, expect, it } from "vitest";
import {
  archivedCampaign,
  CampaignError,
  newCampaign,
  restoredCampaign,
  revisionOf,
  updatedCampaign,
  withoutUndefined,
} from "./campaign-changes";

const alice = { id: "u1", email: "alice@example.com" };
const bob = { id: "u2", email: "bob@example.com" };
const t0 = new Date("2026-12-01T10:00:00Z");
const t1 = new Date("2026-12-02T10:00:00Z");
const t2 = new Date("2026-12-03T10:00:00Z");
const welcome = { en: { lang: "en", headline: "Welcome", bodyMarkdown: "Thanks for coming" } };

const expectCode = (fn: () => unknown, code: string) => {
  expect(fn).toThrow(CampaignError);
  try {
    fn();
  } catch (err) {
    expect(err).toMatchObject({ code });
  }
};

describe("newCampaign", () => {
  it("makes revision 1 with who and when, lowercasing the key", () => {
    expect(
      newCampaign({ key: "NSL26", label: "NSL", status: "active", content: welcome }, alice, t0),
    ).toEqual({
      key: "nsl26",
      label: "NSL",
      internalNotes: "",
      status: "active",
      content: welcome,
      revision: 1,
      createdAt: t0,
      createdBy: alice,
      updatedAt: t0,
      updatedBy: alice,
    });
  });

  it("leaves out optional fields passed as undefined, also inside content", () => {
    const campaign = newCampaign(
      {
        key: "abc",
        label: "A",
        status: "active",
        validFrom: undefined,
        validUntil: undefined,
        content: {
          en: {
            lang: "en",
            headline: "Hi",
            bodyMarkdown: "",
            imageId: undefined,
            imageAlt: undefined,
          },
        },
      },
      alice,
      t0,
    );
    expect(campaign).not.toHaveProperty("validFrom");
    expect(campaign).not.toHaveProperty("validUntil");
    expect(campaign.content.en).toEqual({ lang: "en", headline: "Hi", bodyMarkdown: "" });
  });

  it("rejects invalid input", () => {
    expect(() => newCampaign({ key: "Bad Key", label: "x", status: "draft" }, alice, t0)).toThrow();
  });
});

describe("updatedCampaign", () => {
  const current = newCampaign(
    { key: "abc", label: "A", status: "draft", validUntil: t2 },
    alice,
    t0,
  );

  it("makes the next revision, keeping the key and who created it", () => {
    const next = updatedCampaign(
      current,
      1,
      { label: "A2", status: "active", content: welcome },
      bob,
      t1,
    );
    expect(next).toEqual({
      key: "abc",
      label: "A2",
      internalNotes: "",
      status: "active",
      content: welcome,
      revision: 2,
      createdAt: t0,
      createdBy: alice,
      updatedAt: t1,
      updatedBy: bob,
    });
  });

  it("clears validity that the input leaves out, also when passed as undefined", () => {
    expect(
      updatedCampaign(current, 1, { label: "A", status: "draft" }, bob, t1),
    ).not.toHaveProperty("validUntil");
    expect(
      updatedCampaign(current, 1, { label: "A", status: "draft", validUntil: undefined }, bob, t1),
    ).not.toHaveProperty("validUntil");
    expect(
      updatedCampaign(current, 1, { label: "A", status: "draft", validFrom: t1 }, bob, t1)
        .validFrom,
    ).toEqual(t1);
  });

  it("refuses a save based on an old revision", () => {
    const second = updatedCampaign(current, 1, { label: "Alice", status: "draft" }, alice, t1);
    expectCode(
      () => updatedCampaign(second, 1, { label: "Bob", status: "draft" }, bob, t2),
      "conflict",
    );
  });

  it("refuses to edit an archived campaign", () => {
    const archived = archivedCampaign(current, 1, alice, t1);
    expectCode(
      () => updatedCampaign(archived, 2, { label: "x", status: "draft" }, alice, t2),
      "archived",
    );
  });

  it("rejects invalid input before anything else", () => {
    expect(() => updatedCampaign(current, 1, { label: "", status: "draft" }, bob, t1)).toThrow();
  });
});

describe("archivedCampaign and restoredCampaign", () => {
  const current = newCampaign({ key: "abc", label: "A", status: "active" }, alice, t0);

  it("archives with who and when, and restores as a draft", () => {
    const archived = archivedCampaign(current, 1, bob, t1);
    expect(archived).toMatchObject({
      revision: 2,
      status: "active",
      archivedAt: t1,
      archivedBy: bob,
      updatedBy: bob,
    });

    const restored = restoredCampaign(archived, 2, alice, t2);
    expect(restored).toMatchObject({
      revision: 3,
      status: "draft",
      updatedAt: t2,
      updatedBy: alice,
    });
    expect(restored).not.toHaveProperty("archivedAt");
    expect(restored).not.toHaveProperty("archivedBy");
  });

  it("refuses to archive twice or restore what isn't archived", () => {
    const archived = archivedCampaign(current, 1, bob, t1);
    expectCode(() => archivedCampaign(archived, 2, bob, t2), "archived");
    expectCode(() => restoredCampaign(current, 1, bob, t2), "not-archived");
  });

  it("checks the revision", () => {
    expectCode(() => archivedCampaign(current, 2, bob, t1), "conflict");
    expectCode(
      () => restoredCampaign(archivedCampaign(current, 1, bob, t1), 1, bob, t2),
      "conflict",
    );
  });
});

describe("revisionOf", () => {
  it("records the stored campaign with the change", () => {
    const campaign = newCampaign({ key: "abc", label: "A", status: "draft" }, alice, t0);
    expect(revisionOf(campaign, "create", alice, t0)).toEqual({
      campaignKey: "abc",
      revision: 1,
      changeType: "create",
      snapshot: campaign,
      changedBy: alice,
      changedAt: t0,
    });
  });
});

describe("withoutUndefined", () => {
  it("removes undefined properties deeply and keeps dates, nulls and arrays", () => {
    expect(
      withoutUndefined({
        a: undefined,
        b: { c: undefined, d: 1 },
        e: [{ f: undefined }],
        g: t0,
        h: null,
      }),
    ).toEqual({
      b: { d: 1 },
      e: [{}],
      g: t0,
      h: null,
    });
    expect(withoutUndefined({ g: t0 }).g).toBeInstanceOf(Date);
  });
});
