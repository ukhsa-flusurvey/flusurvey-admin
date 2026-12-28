import { describe, expect, it } from "vitest";
import {
  addToUkDate,
  changedFields,
  describeCampaignState,
  displayLink,
  formatCampaignTime,
  instantToZoned,
  signupLink,
  suggestKey,
  zonedToInstant,
  previousRevision,
} from "./display";
import type { Campaign } from "./schemas";

// These hold whatever time zone the tests run in (try TZ=America/New_York pnpm test).

describe("UK time", () => {
  it("reads a winter time as GMT", () => {
    expect(zonedToInstant("2026-12-01", "09:00")?.toISOString()).toBe("2026-12-01T09:00:00.000Z");
  });

  it("reads a summer time as BST", () => {
    expect(zonedToInstant("2026-07-01", "09:00")?.toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });

  it("handles the days the clocks change", () => {
    // 29 Mar 2026: clocks go forward at 01:00 GMT; 25 Oct 2026: back at 02:00 BST.
    expect(zonedToInstant("2026-03-29", "12:00")?.toISOString()).toBe("2026-03-29T11:00:00.000Z");
    expect(zonedToInstant("2026-10-25", "12:00")?.toISOString()).toBe("2026-10-25T12:00:00.000Z");
  });

  it("takes midnight for a date without a time", () => {
    expect(zonedToInstant("2026-12-01", "")?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("is empty without a date, and invalid for nonsense", () => {
    expect(zonedToInstant("", "09:00")).toBeUndefined();
    expect(zonedToInstant("tomorrow", "")?.getTime()).toBeNaN();
  });

  it("round-trips instants", () => {
    for (const iso of ["2026-12-01T09:05:00Z", "2026-07-01T22:30:00Z", "2027-01-31T23:59:00Z"]) {
      const { date, time } = instantToZoned(new Date(iso));
      expect(zonedToInstant(date, time)?.getTime()).toBe(new Date(iso).getTime());
    }
    expect(instantToZoned(new Date("2026-07-01T23:30:00Z"))).toEqual({
      date: "2026-07-02",
      time: "00:30",
    });
    expect(instantToZoned(undefined)).toEqual({ date: "", time: "" });
  });

  it("shows times in UK time", () => {
    expect(formatCampaignTime(new Date("2026-07-01T17:00:00Z"))).toBe("1 Jul 2026, 18:00");
  });
});

describe("describeCampaignState", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const base = { status: "active" as const };

  it("says a live campaign without an end has none", () => {
    expect(describeCampaignState(base, now)).toMatchObject({ state: "active", headline: "Live" });
    expect(describeCampaignState(base, now).detail).toContain("No end date");
  });

  it("gives the end of a live campaign in UK time and relative", () => {
    const d = describeCampaignState({ ...base, validUntil: new Date("2027-01-31T18:00:00Z") }, now);
    expect(d.detail).toContain("Ends 31 Jan 2027, 18:00 UK time (in about 2 months)");
  });

  it("says when a scheduled campaign goes live", () => {
    const d = describeCampaignState({ ...base, validFrom: new Date("2026-12-14T09:00:00Z") }, now);
    expect(d).toMatchObject({ state: "scheduled", headline: "Scheduled" });
    expect(d.detail).toContain("Goes live 14 Dec 2026, 09:00 UK time (in 3 days)");
  });

  it("says when an expired campaign ended", () => {
    const d = describeCampaignState({ ...base, validUntil: new Date("2026-12-01T00:00:00Z") }, now);
    expect(d).toMatchObject({ state: "expired" });
    expect(d.detail).toContain("Ended 1 Dec 2026, 00:00 UK time (11 days ago)");
  });

  it("names who archived a campaign", () => {
    const d = describeCampaignState(
      { ...base, archivedAt: now, archivedBy: { id: "u1", email: "rita@example.com" } },
      now,
    );
    expect(d.detail).toContain("by rita@example.com");
  });

  it("tells how to make a draft live", () => {
    expect(describeCampaignState({ status: "draft" }, now).detail).toContain("Activate it");
  });
});

describe("links and keys", () => {
  it("builds the signup link, with or without a trailing slash", () => {
    expect(signupLink("https://flusurvey.net/", "fair")).toBe("https://flusurvey.net/et/fair");
    expect(displayLink("https://flusurvey.net/et/fair")).toBe("flusurvey.net/et/fair");
  });

  it.each([
    ["Winter Fair 2026!", "winter-fair-2026"],
    ["  Café   Crème  ", "cafe-creme"],
    ["--A--B--", "a-b"],
    ["x".repeat(50), "x".repeat(40)],
    ["a".repeat(39) + " b", "a".repeat(39)],
    ["!!!", ""],
  ])("suggests a key from %s", (label, key) => {
    expect(suggestKey(label)).toBe(key);
  });
});

describe("changedFields", () => {
  const by = { id: "u1", email: "a@example.com" };
  const c: Campaign = {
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

  it("lists nothing for the first revision", () => {
    expect(changedFields(undefined, c)).toEqual([]);
  });

  it("names the fields that changed, not the bookkeeping", () => {
    const after = {
      ...c,
      label: "Fair 2",
      validUntil: new Date(1),
      revision: 2,
      updatedAt: new Date(5),
    };
    expect(changedFields(c, after)).toEqual(["name", "end date"]);
  });

  it("notices a cleared date", () => {
    expect(changedFields({ ...c, validFrom: new Date(1) }, c)).toEqual(["start date"]);
  });

  it("notices archiving and restoring, but not another archive time", () => {
    const archived = { ...c, archivedAt: new Date(1), archivedBy: by };
    expect(changedFields(c, { ...archived, label: "Fair 2" })).toEqual(["name", "archive state"]);
    expect(changedFields(archived, c)).toEqual(["archive state"]);
    expect(changedFields(archived, { ...archived, archivedAt: new Date(2) })).toEqual([]);
  });
});

describe("times the clocks skip or repeat", () => {
  it("refuses a time that doesn't exist in spring", () => {
    expect(zonedToInstant("2027-03-28", "01:30")?.getTime()).toBeNaN();
    expect(zonedToInstant("2027-03-28", "02:00")?.toISOString()).toBe("2027-03-28T01:00:00.000Z");
  });
});

describe("addToUkDate", () => {
  it.each([
    ["2027-05-01", { months: 1 }, "2027-06-01"],
    ["2027-01-31", { months: 1 }, "2027-02-28"],
    ["2026-12-20", { days: 14 }, "2027-01-03"],
    ["2026-11-30", { months: 3 }, "2027-02-28"],
  ])("moves %s by %o to %s", (date, add, expected) => {
    expect(addToUkDate(date, add)).toBe(expected);
  });
});

describe("previousRevision", () => {
  it("skips a gap, where a snapshot is missing", () => {
    const list = [{ revision: 4 }, { revision: 3 }, { revision: 1 }];
    expect(list.map((_, i) => previousRevision(list, i)?.revision)).toEqual([
      3,
      undefined,
      undefined,
    ]);
  });
});
