import { describe, expect, it } from "vitest";
import { findLiveCampaign, getCampaignState, keyForLog, normalizeCampaignKey } from "./model";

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

describe("normalizeCampaignKey and keyForLog", () => {
  it("normalizes keys from URLs", () => {
    expect(normalizeCampaignKey("NSL26")).toBe("nsl26");
    expect(normalizeCampaignKey("<script>")).toBeUndefined();
    expect(normalizeCampaignKey(42)).toBeUndefined();
  });

  it("makes keys safe to log", () => {
    expect(keyForLog("Bad\nKey<x>")).toBe("bad?key?x?");
    expect(keyForLog("x".repeat(100))).toHaveLength(40);
  });
});

describe("findLiveCampaign", () => {
  const list = [
    { key: "live", status: "active" as const },
    { key: "ended", status: "active" as const, validUntil: new Date("2026-12-07T11:59:00Z") },
  ];

  it("finds a live campaign case-insensitively", () => {
    expect(findLiveCampaign(list, "LIVE", now)?.key).toBe("live");
  });

  it("drops a campaign that expired since the list was cached", () => {
    expect(findLiveCampaign(list, "ended", now)).toBeUndefined();
  });

  it("ignores unknown and malformed keys", () => {
    expect(findLiveCampaign(list, "other", now)).toBeUndefined();
    expect(findLiveCampaign(list, undefined, now)).toBeUndefined();
  });
});
