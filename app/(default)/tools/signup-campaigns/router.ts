import "server-only";

import { TRPCError } from "@trpc/server";
import type { Db } from "mongodb";
import { z } from "zod";
import {
  archiveCampaign,
  createCampaign,
  exportCampaigns,
  getCampaign,
  importCampaign,
  listCampaignRevisions,
  listCampaigns,
  missingCampaignImages,
  previewImport,
  restoreCampaign,
  restoreCampaignRevision,
  updateCampaign,
} from "@/lib/signup-campaigns/admin-queries";
import { CampaignError } from "@/lib/signup-campaigns/campaign-changes";
import { changedFields, previousRevision } from "@/lib/signup-campaigns/display";
import {
  getCampaignsDb,
  getParticipantUsersDb,
  isCampaignsDbConfigured,
  participantUsersDbName,
} from "@/lib/signup-campaigns/db";
import {
  CAMPAIGN_IMAGE_LIMITS,
  checkStoredCampaignImage,
  processCampaignImage,
  saveCampaignImage,
} from "@/lib/signup-campaigns/images";
import {
  ensureSignupCampaignIndexes,
  missingSignupCampaignIndexes,
} from "@/lib/signup-campaigns/indexes";
import {
  campaignContentSchema,
  campaignKeySchema,
  exportedCampaignSchema,
  exportedImageSchema,
  newCampaignSchema,
  type Campaign,
  type ChangedBy,
} from "@/lib/signup-campaigns/schemas";
import {
  cachedCounts,
  countSignupsByCampaign,
  NotAUsersDbError,
  SIGNUP_COUNTS_CACHE_MS,
} from "@/lib/signup-campaigns/signup-counts";
import { IMPORT_BATCH } from "@/lib/signup-campaigns/transfer";
import { changedByFromToken, toCampaignTRPCError } from "@/lib/signup-campaigns/trpc-helpers";
import { adminProcedure, moduleProcedure, router } from "@/lib/trpc/init";

export const SIGNUP_CAMPAIGNS_MODULE_ID = "signup-campaigns";

/** Answers the campaign code's errors with the right tRPC error instead of a 500. */
const withCampaignErrors = <T extends typeof adminProcedure>(procedure: T) =>
  procedure.use(async ({ next }) => {
    const result = await next();
    if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
      const mapped = toCampaignTRPCError(result.error.cause);
      if (mapped) throw mapped;
    }
    return result;
  });

/** Users with the module's app role (and admins), with the campaign database as `ctx.db`. */
const campaignsProcedure = withCampaignErrors(moduleProcedure(SIGNUP_CAMPAIGNS_MODULE_ID)).use(
  async ({ next }) => next({ ctx: { db: await getCampaignsDb() } }),
);

/** For changes: also who makes them, and only once the indexes exist. */
const writeProcedure = campaignsProcedure.use(async ({ ctx, next }) => {
  const missing = await missingSignupCampaignIndexes(ctx.db);
  if (missing.length) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "The campaign database isn't set up yet (its indexes are missing); an admin sets it up under Database setup",
    });
  }
  return next({ ctx: { by: changedByFromToken(ctx.accessToken, ctx.session?.user?.email) } });
});

const keyInput = z.object({ key: campaignKeySchema });
const changeInput = z.object({ key: campaignKeySchema, expectedRevision: z.number().int().min(1) });

/** The webapp's base URL, for signup links; flusurvey.net unless the environment says otherwise. */
const webappUrl = () => process.env.SIGNUP_CAMPAIGNS_WEBAPP_URL || "https://flusurvey.net";

/** Signups per campaign key, counted at most every few minutes for the whole server process. */
const signupCounts = cachedCounts(
  async () => countSignupsByCampaign(await getParticipantUsersDb()),
  SIGNUP_COUNTS_CACHE_MS,
);

/**
 * Changes some editable fields and keeps the others as they are in the revision the editor
 * loaded; a campaign that has moved on since fails with a conflict.
 */
async function changeFields(
  db: Db,
  key: string,
  expectedRevision: number,
  by: ChangedBy,
  change: Partial<Pick<Campaign, "label" | "internalNotes" | "status" | "content">> &
    Partial<Record<"validFrom" | "validUntil", Date | undefined>>,
) {
  const current = await getCampaign(db, key);
  if (!current) throw new CampaignError("not-found", `No campaign with the key ${key}`);
  if (current.revision !== expectedRevision) {
    throw new CampaignError(
      "conflict",
      `The campaign changed since revision ${expectedRevision}; reload it`,
    );
  }
  const { label, internalNotes, status, validFrom, validUntil, content } = {
    ...current,
    ...change,
  };
  return updateCampaign(
    db,
    key,
    expectedRevision,
    { label, internalNotes, status, validFrom, validUntil, content },
    by,
  );
}

export const signupCampaignsRouter = router({
  /**
   * Whether the campaign database is configured, reachable and set up; admins may set it up.
   * Also the webapp's URL for signup links.
   */
  status: withCampaignErrors(moduleProcedure(SIGNUP_CAMPAIGNS_MODULE_ID)).query(async ({ ctx }) => {
    const base = {
      missingIndexes: [] as string[],
      canSetUp: ctx.permissions.isAdmin,
      webappUrl: webappUrl(),
    };
    if (!isCampaignsDbConfigured()) {
      return { ...base, state: "not-configured" as const };
    }
    try {
      const missingIndexes = await missingSignupCampaignIndexes(await getCampaignsDb());
      return {
        ...base,
        state: missingIndexes.length ? ("missing-indexes" as const) : ("ready" as const),
        missingIndexes,
      };
    } catch (err) {
      console.error("Signup campaigns: can't check the database:", err);
      return { ...base, state: "unreachable" as const };
    }
  }),

  /** Creates the indexes; admins only. Safe to run again. */
  createIndexes: withCampaignErrors(adminProcedure).mutation(async () => {
    const db = await getCampaignsDb();
    await ensureSignupCampaignIndexes(db);
    return { missingIndexes: await missingSignupCampaignIndexes(db) };
  }),

  /**
   * Signups per campaign key (counts only), a few minutes old at most; unavailable without a
   * participant users database or when it can't be read, so the rest of the module still works.
   */
  signupCounts: withCampaignErrors(moduleProcedure(SIGNUP_CAMPAIGNS_MODULE_ID)).query(async () => {
    if (!participantUsersDbName()) {
      return {
        state: "unavailable" as const,
        reason: "Set INSTANCE_ID or PARTICIPANT_USERS_DB_NAME to count signups",
      };
    }
    try {
      return { state: "ok" as const, ...(await signupCounts()) };
    } catch (err) {
      console.error("Signup campaigns: can't count signups:", err);
      return {
        state: "unavailable" as const,
        reason:
          err instanceof NotAUsersDbError
            ? `${err.message}; check PARTICIPANT_USERS_DB_NAME`
            : "Couldn't read the participant database",
      };
    }
  }),

  /** All campaigns, archived ones included, most recently changed first. */
  list: campaignsProcedure.query(async ({ ctx }) => {
    return listCampaigns(ctx.db);
  }),

  get: campaignsProcedure.input(keyInput).query(async ({ ctx, input }) => {
    const campaign = await getCampaign(ctx.db, input.key);
    if (!campaign)
      throw new TRPCError({ code: "NOT_FOUND", message: `No campaign with the key ${input.key}` });
    return campaign;
  }),

  /** The campaign's revisions, newest first, each with the fields it changed. */
  revisions: campaignsProcedure.input(keyInput).query(async ({ ctx, input }) => {
    const revisions = await listCampaignRevisions(ctx.db, input.key);
    return revisions.map((r, i) => {
      const previous = previousRevision(revisions, i);
      // Unknown when the revision before is missing.
      const known = previous || r.revision === 1;
      return { ...r, changed: known ? changedFields(previous?.snapshot, r.snapshot) : undefined };
    });
  }),

  /** A new campaign starts as a draft without dates or welcome box. */
  create: writeProcedure
    .input(
      z.object({
        key: campaignKeySchema,
        label: z.string().trim().min(1).max(100),
        internalNotes: z.string().max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const campaign = await createCampaign(
        ctx.db,
        newCampaignSchema.parse({ ...input, status: "draft" }),
        ctx.by,
      );
      return campaign;
    }),

  /**
   * Name, notes, dates and the welcome boxes; dates left out are cleared, and `content` replaces
   * all boxes. Every image a box shows must have been uploaded first.
   */
  update: writeProcedure
    .input(
      changeInput.extend({
        label: z.string().trim().min(1).max(100),
        internalNotes: z.string().max(2000),
        validFrom: z.date().optional(),
        validUntil: z.date().optional(),
        content: campaignContentSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { key, expectedRevision, label, internalNotes, validFrom, validUntil, content } = input;
      const imageIds = Object.values(content).flatMap((box) => (box.imageId ? [box.imageId] : []));
      const missing = await missingCampaignImages(ctx.db, [...new Set(imageIds)]);
      if (missing.length) {
        throw new CampaignError(
          "unknown-image",
          "An image of the welcome box isn't stored; upload it again",
        );
      }
      const campaign = await changeFields(ctx.db, key, expectedRevision, ctx.by, {
        label,
        internalNotes,
        validFrom,
        validUntil,
        content,
      });
      return campaign;
    }),

  /**
   * Checks, re-encodes and stores an image for a welcome box, and returns its ID. The box shows it
   * once the campaign is saved with that ID; an image never saved stays stored, unused.
   */
  uploadImage: writeProcedure
    .input(
      z.object({
        // Base64 of at most 5 MB.
        dataBase64: z
          .base64()
          .max(
            Math.ceil(CAMPAIGN_IMAGE_LIMITS.maxUploadBytes / 3) * 4,
            "The file is larger than 5 MB",
          ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const image = await processCampaignImage(Buffer.from(input.dataBase64, "base64"));
      await saveCampaignImage(ctx.db, image, ctx.by);
      return { id: image.id, width: image.width, height: image.height };
    }),

  /** Activates a campaign (live within its dates) or sets it back to a draft. */
  setStatus: writeProcedure
    .input(changeInput.extend({ status: z.enum(["draft", "active"]) }))
    .mutation(async ({ ctx, input }) => {
      const campaign = await changeFields(ctx.db, input.key, input.expectedRevision, ctx.by, {
        status: input.status,
      });
      return campaign;
    }),

  archive: writeProcedure.input(changeInput).mutation(async ({ ctx, input }) => {
    const campaign = await archiveCampaign(ctx.db, input.key, input.expectedRevision, ctx.by);
    return campaign;
  }),

  restore: writeProcedure.input(changeInput).mutation(async ({ ctx, input }) => {
    const campaign = await restoreCampaign(ctx.db, input.key, input.expectedRevision, ctx.by);
    return campaign;
  }),

  /** Name, notes, dates and welcome box as they were in `revision`, as a new revision. */
  restoreRevision: writeProcedure
    .input(changeInput.extend({ revision: z.number().int().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const { key, expectedRevision, revision } = input;
      return restoreCampaignRevision(ctx.db, key, expectedRevision, revision, ctx.by);
    }),

  /**
   * The chosen campaigns as one file, with their images. A mutation although it only reads, so
   * the keys go in the request body and the images don't stay in the query cache.
   */
  export: campaignsProcedure
    .input(z.object({ keys: z.array(campaignKeySchema).min(1) }))
    .mutation(async ({ ctx, input }) => exportCampaigns(ctx.db, input.keys)),

  /**
   * An import file arrives in pieces, so its size isn't bound by the request limit: first each
   * image is checked and the campaigns previewed in batches, then each campaign is imported with
   * the images it needs.
   */
  checkImportImage: campaignsProcedure
    .input(z.object({ image: exportedImageSchema }))
    .mutation(async ({ input }) => {
      await checkStoredCampaignImage(input.image);
    }),

  /** The dry run of an import: what it would do per campaign. Writes nothing. */
  previewImport: campaignsProcedure
    .input(z.object({ campaigns: z.array(exportedCampaignSchema).min(1).max(IMPORT_BATCH) }))
    .mutation(async ({ ctx, input }) => previewImport(ctx.db, input.campaigns)),

  /** Imports one campaign on top of the revision the preview showed. */
  importCampaign: writeProcedure
    .input(
      z.object({
        campaign: exportedCampaignSchema,
        expectedRevision: z.number().int().min(1).nullable(),
        images: z.array(exportedImageSchema),
      }),
    )
    .mutation(async ({ ctx, input }) =>
      importCampaign(ctx.db, input.campaign, input.expectedRevision, input.images, ctx.by),
    ),
});
