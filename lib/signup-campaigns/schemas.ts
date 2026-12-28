import { z } from "zod";

// The campaign documents as the admin stores them. The webapp reads the same documents with its own
// read-only schema, so a change here needs a matching change there (see README.md).

export const CAMPAIGN_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CAMPAIGN_KEY_MAX_LENGTH = 40;

export const campaignKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(CAMPAIGN_KEY_MAX_LENGTH)
  .regex(CAMPAIGN_KEY_PATTERN, "Use lowercase letters, digits and single dashes");

export const imageIdSchema = z.string().regex(/^[a-f0-9]{64}$/, "Expected a sha256 hex digest");

export const CAMPAIGN_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const campaignImageTypeSchema = z.enum(CAMPAIGN_IMAGE_TYPES);
/** Largest upload accepted, before re-encoding. */
export const CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Shortest acceptable longest side: anything smaller looks blurred in the box's frame. */
export const CAMPAIGN_IMAGE_MIN_DIMENSION = 300;
export type CampaignImageType = z.infer<typeof campaignImageTypeSchema>;

/** The welcome box for one app locale. `lang` is the language the text is written in (a BCP 47 tag). */
export const campaignLocaleContentSchema = z
  .object({
    lang: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "Expected a language tag such as en or zh-HK"),
    /** Before CAMP-16: a plain-text title above the message. Optional now; the editor moves it into the message. */
    headline: z.string().trim().min(1).max(120).optional(),
    bodyMarkdown: z.string().max(4000),
    imageId: imageIdSchema.optional(),
    imageAlt: z.string().trim().min(1).max(300).optional(),
    /** `cover` fills the image's frame (cropping it), as for a photo; `contain` shows it whole, as for a logo. Cover when unset. */
    imageFit: z.enum(["cover", "contain"]).optional(),
  })
  .refine((c) => !c.imageId || c.imageAlt, {
    message: "An image needs alt text",
    path: ["imageAlt"],
  })
  .refine((c) => c.headline || c.bodyMarkdown.trim(), {
    message: "A welcome box needs a message",
    path: ["bodyMarkdown"],
  });
export type CampaignLocaleContent = z.infer<typeof campaignLocaleContentSchema>;

/** App locale (such as `en`) to welcome box. Empty when the campaign only sets the signup flag. */
export const campaignContentSchema = z.record(
  z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  campaignLocaleContentSchema,
);

export const campaignStatusSchema = z.enum(["draft", "active"]);

export const changedBySchema = z.object({
  id: z.string().min(1),
  email: z.string(),
});
export type ChangedBy = z.infer<typeof changedBySchema>;

const validityRefinement = {
  check: (c: { validFrom?: Date; validUntil?: Date }) =>
    !c.validFrom || !c.validUntil || c.validFrom < c.validUntil,
  message: { message: "validUntil must be after validFrom", path: ["validUntil"] },
};

const editableFields = {
  label: z.string().trim().min(1).max(100),
  internalNotes: z.string().max(2000).default(""),
  status: campaignStatusSchema,
  validFrom: z.date().optional(),
  validUntil: z.date().optional(),
  content: campaignContentSchema.default({}),
};

/** What an editor can change. */
export const campaignInputSchema = z
  .object(editableFields)
  .refine(validityRefinement.check, validityRefinement.message);
export type CampaignInput = z.input<typeof campaignInputSchema>;

/** Creating also sets the key, which never changes afterwards. */
export const newCampaignSchema = z
  .object({ key: campaignKeySchema, ...editableFields })
  .refine(validityRefinement.check, validityRefinement.message);
export type NewCampaign = z.input<typeof newCampaignSchema>;

/** A document in the `campaigns` collection. */
export const campaignSchema = z
  .object({
    key: campaignKeySchema,
    ...editableFields,
    archivedAt: z.date().optional(),
    archivedBy: changedBySchema.optional(),
    revision: z.number().int().min(1),
    createdAt: z.date(),
    createdBy: changedBySchema,
    updatedAt: z.date(),
    updatedBy: changedBySchema,
  })
  .refine(validityRefinement.check, validityRefinement.message);
export type Campaign = z.infer<typeof campaignSchema>;

export const campaignChangeTypeSchema = z.enum([
  "create",
  "update",
  "archive",
  "restore",
  "import",
]);
export type CampaignChangeType = z.infer<typeof campaignChangeTypeSchema>;

/** A document in the append-only `campaign_revisions` collection: the campaign as it was after the change. */
export const campaignRevisionSchema = z.object({
  campaignKey: campaignKeySchema,
  revision: z.number().int().min(1),
  changeType: campaignChangeTypeSchema,
  /** For a `restore` of an earlier version: its revision. Unset when an archived campaign came back. */
  restoredRevision: z.number().int().min(1).optional(),
  snapshot: campaignSchema,
  changedBy: changedBySchema,
  changedAt: z.date(),
});
export type CampaignRevision = z.infer<typeof campaignRevisionSchema>;

/** A document in `campaign_images` without its bytes. `_id` is the sha256 of the stored bytes. */
export const campaignImageInfoSchema = z.object({
  _id: imageIdSchema,
  mimeType: campaignImageTypeSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  byteLength: z.number().int().positive(),
  createdAt: z.date(),
  createdBy: changedBySchema,
});
export type CampaignImageInfo = z.infer<typeof campaignImageInfoSchema>;

/** File format for moving campaigns between environments. Revisions and who changed what stay behind. */
export const CAMPAIGN_EXPORT_FORMAT = "flusurvey-signup-campaigns";

export const exportedCampaignSchema = z
  .object({
    key: campaignKeySchema,
    label: editableFields.label,
    internalNotes: z.string().max(2000),
    status: campaignStatusSchema,
    archived: z.boolean(),
    validFrom: z.iso.datetime().optional(),
    validUntil: z.iso.datetime().optional(),
    content: campaignContentSchema,
  })
  .refine(
    (c) =>
      validityRefinement.check({
        validFrom: c.validFrom ? new Date(c.validFrom) : undefined,
        validUntil: c.validUntil ? new Date(c.validUntil) : undefined,
      }),
    validityRefinement.message,
  );
export type ExportedCampaign = z.infer<typeof exportedCampaignSchema>;

/** An image as an export file has it: its stored bytes, whose sha256 is the ID. */
export const exportedImageSchema = z.object({
  id: imageIdSchema,
  mimeType: campaignImageTypeSchema,
  dataBase64: z.base64(),
});
export type ExportedImage = z.infer<typeof exportedImageSchema>;

export const campaignExportSchema = z
  .object({
    format: z.literal(CAMPAIGN_EXPORT_FORMAT),
    version: z.literal(1),
    exportedAt: z.iso.datetime(),
    campaigns: z.array(exportedCampaignSchema),
    images: z.array(exportedImageSchema),
  })
  .superRefine((file, ctx) => {
    const keys = new Set<string>();
    file.campaigns.forEach((c, i) => {
      if (keys.has(c.key)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate key ${c.key}`,
          path: ["campaigns", i, "key"],
        });
      }
      keys.add(c.key);
    });
    const imageIds = new Set(file.images.map((img) => img.id));
    file.campaigns.forEach((c, i) => {
      for (const [locale, content] of Object.entries(c.content)) {
        if (content.imageId && !imageIds.has(content.imageId)) {
          ctx.addIssue({
            code: "custom",
            message: `Image ${content.imageId} is missing from the file`,
            path: ["campaigns", i, "content", locale, "imageId"],
          });
        }
      }
    });
  });
export type CampaignExport = z.infer<typeof campaignExportSchema>;
