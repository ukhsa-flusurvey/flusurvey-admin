import { TRPCError } from "@trpc/server";
import { MongoNetworkError, MongoServerSelectionError } from "mongodb";
import { ZodError } from "zod";
import { CampaignError, type CampaignErrorCode } from "./campaign-changes";
import { CampaignImageError } from "./images";
import type { ChangedBy } from "./schemas";

// For the signup campaigns tRPC router, without a database, so the unit tests cover them.

const campaignErrorCodes: Record<CampaignErrorCode, TRPCError["code"]> = {
  "not-found": "NOT_FOUND",
  conflict: "CONFLICT",
  "key-taken": "CONFLICT",
  archived: "PRECONDITION_FAILED",
  "not-archived": "PRECONDITION_FAILED",
  "unknown-image": "BAD_REQUEST",
};

/**
 * The tRPC error to answer with for an error the campaign code threw, or undefined to leave it an
 * unexpected error (whose message the browser never sees).
 */
export function toCampaignTRPCError(err: unknown): TRPCError | undefined {
  if (err instanceof CampaignError) {
    return new TRPCError({ code: campaignErrorCodes[err.code], message: err.message, cause: err });
  }
  if (err instanceof CampaignImageError) {
    return new TRPCError({ code: "BAD_REQUEST", message: err.message, cause: err });
  }
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    return new TRPCError({ code: "BAD_REQUEST", message: `${where}${issue?.message}`, cause: err });
  }
  if (err instanceof MongoServerSelectionError || err instanceof MongoNetworkError) {
    return new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "The campaign database can't be reached",
      cause: err,
    });
  }
  if (err instanceof Error && err.name === "CampaignsDbNotConfiguredError") {
    return new TRPCError({ code: "PRECONDITION_FAILED", message: err.message, cause: err });
  }
  return undefined;
}

/**
 * Who makes a change: the management user ID (the `sub` of their management API token, which the
 * management API has accepted by the time a module procedure runs) and their email.
 */
export function changedByFromToken(
  accessToken: string,
  email: string | null | undefined,
): ChangedBy {
  let sub: unknown;
  try {
    const payload = accessToken.split(".")[1];
    sub = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).sub;
  } catch {
    sub = undefined;
  }
  if (typeof sub !== "string" || !sub) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "The session has no user ID" });
  }
  return { id: sub, email: email ?? "" };
}
