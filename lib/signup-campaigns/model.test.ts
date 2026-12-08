import { describe, expect, it } from "vitest";
import { getCampaignState } from "./model";

const now = new Date("2026-12-07T12:00:00Z");
const before = new Date("2026-12-01T00:00:00Z");
const after = new Date("2026-12-31T00:00:00Z");

describe("getCampaignState", () => {
  it.each([
    [{ status: "active" }, "active"],
    [{ status: "draft" }, "draft"],
    [{ status: "active", archivedAt: before }, "archived"],
    [{ status: "draft", archivedAt: before }, "archived"],
    [{ status: "active", validFrom: after }, "scheduled"],
    [{ status: "active", validUntil: before }, "expired"],
    [{ status: "active", validUntil: now }, "expired"],
    [{ status: "active", validFrom: before, validUntil: after }, "active"],
  ] as const)("%j is %s", (campaign, state) => {
    expect(getCampaignState(campaign, now)).toBe(state);
  });
});
