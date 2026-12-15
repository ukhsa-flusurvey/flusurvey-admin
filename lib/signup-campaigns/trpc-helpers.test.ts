import { MongoNetworkError } from "mongodb";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CampaignError } from "./campaign-changes";
import { CampaignImageError } from "./images";
import { changedByFromToken, toCampaignTRPCError } from "./trpc-helpers";

const token = (payload: object) =>
  ["e30", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

describe("toCampaignTRPCError", () => {
  it.each([
    ["not-found", "NOT_FOUND"],
    ["conflict", "CONFLICT"],
    ["key-taken", "CONFLICT"],
    ["archived", "PRECONDITION_FAILED"],
    ["not-archived", "PRECONDITION_FAILED"],
    ["unknown-image", "BAD_REQUEST"],
  ] as const)("answers a CampaignError %s with %s and its message", (code, trpcCode) => {
    const err = toCampaignTRPCError(new CampaignError(code, "the message"));
    expect(err).toMatchObject({ code: trpcCode, message: "the message" });
  });

  it("answers a refused image with BAD_REQUEST and its message", () => {
    const err = toCampaignTRPCError(new CampaignImageError("too-small", "Too small"));
    expect(err).toMatchObject({ code: "BAD_REQUEST", message: "Too small" });
  });

  it("answers a validation error with BAD_REQUEST, naming the field", () => {
    const result = z.object({ label: z.string().min(1, "Too short") }).safeParse({ label: "" });
    expect(toCampaignTRPCError(result.error)).toMatchObject({
      code: "BAD_REQUEST",
      message: "label: Too short",
    });
  });

  it("answers an unreachable database with SERVICE_UNAVAILABLE", () => {
    const err = new MongoNetworkError("connect ECONNREFUSED");
    expect(toCampaignTRPCError(err)).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("answers a missing configuration with PRECONDITION_FAILED", () => {
    const err = Object.assign(new Error("Set CAMPAIGNS_MONGO_URI"), {
      name: "CampaignsDbNotConfiguredError",
    });
    expect(toCampaignTRPCError(err)).toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("leaves other errors unexpected", () => {
    expect(toCampaignTRPCError(new Error("boom"))).toBeUndefined();
    expect(toCampaignTRPCError("boom")).toBeUndefined();
  });
});

describe("changedByFromToken", () => {
  it("takes the user ID from the token and the email from the session", () => {
    expect(changedByFromToken(token({ sub: "abc123" }), "a@example.com")).toEqual({
      id: "abc123",
      email: "a@example.com",
    });
  });

  it("keeps the email empty when the session has none", () => {
    expect(changedByFromToken(token({ sub: "abc123" }), null)).toEqual({ id: "abc123", email: "" });
  });

  it.each([["not-a-jwt"], [token({})], [token({ sub: 42 })]])(
    "refuses a token without a user ID (%s)",
    (t) => {
      expect(() => changedByFromToken(t, "a@example.com")).toThrow(
        expect.objectContaining({ code: "UNAUTHORIZED" }),
      );
    },
  );
});
