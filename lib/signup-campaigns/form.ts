import { z } from "zod";
import { instantToZoned, zonedToInstant } from "./display";
import {
  CAMPAIGN_KEY_MAX_LENGTH,
  CAMPAIGN_KEY_PATTERN,
  type Campaign,
  type CampaignLocaleContent,
} from "./schemas";

// The admin's campaign forms: what editors type, and how it becomes the router's input.
// Dates and times are entered in UK time (display.ts), whatever the editor's browser is set to.

const label = z
  .string()
  .trim()
  .min(1, "Give the campaign a name")
  .max(100, "At most 100 characters");
const internalNotes = z.string().max(2000, "At most 2000 characters");

export const newCampaignFormSchema = z.object({
  label,
  key: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "At least 2 characters")
    .max(CAMPAIGN_KEY_MAX_LENGTH, `At most ${CAMPAIGN_KEY_MAX_LENGTH} characters`)
    .regex(CAMPAIGN_KEY_PATTERN, "Only lowercase letters, digits and single dashes"),
  internalNotes,
});
export type NewCampaignFormValues = z.input<typeof newCampaignFormSchema>;

export const emptyNewCampaignForm: NewCampaignFormValues = {
  label: "",
  key: "",
  internalNotes: "",
};

/**
 * The webapp's locales (its `i18n/routing.ts`), each with its own welcome box. Keep the two in step.
 * Boxes stored for other locales are kept as they are.
 */
export const WEBAPP_LOCALES = [{ code: "en", name: "English" }] as const;

/** One locale's welcome box as the editor fills it in; an empty `imageId` means no image. */
export const welcomeBoxFormSchema = z
  .object({
    lang: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "A language tag such as en or zh-HK"),
    bodyMarkdown: z
      .string()
      .max(4000, "At most 4000 characters")
      .refine((v) => v.trim(), "Write the message"),
    imageId: z.string(),
    imageAlt: z.string().trim().max(300, "At most 300 characters"),
    imageFit: z.enum(["cover", "contain"]),
  })
  .refine((b) => !b.imageId || b.imageAlt, {
    message: "Describe the image for people who can't see it",
    path: ["imageAlt"],
  });
export type WelcomeBoxFormValues = z.input<typeof welcomeBoxFormSchema>;

export const emptyWelcomeBox = (lang: string): WelcomeBoxFormValues => ({
  lang,
  bodyMarkdown: "",
  imageId: "",
  imageAlt: "",
  imageFit: "cover",
});

/** Characters that would turn a plain-text headline into Markdown formatting, HTML or entities. */
const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>#&]/g, "\\$&");

/**
 * The message as the editor shows it. A headline stored before CAMP-16 becomes the message's first
 * heading, so saving the box keeps it in the text instead of a separate field.
 */
export function welcomeBoxMessage(c: Pick<CampaignLocaleContent, "headline" | "bodyMarkdown">) {
  if (!c.headline) return c.bodyMarkdown;
  const heading = `## ${escapeMarkdown(c.headline)}`;
  return c.bodyMarkdown.trim() ? `${heading}\n\n${c.bodyMarkdown}` : heading;
}

export function contentToWelcomeBoxForm(c: CampaignLocaleContent): WelcomeBoxFormValues {
  return {
    lang: c.lang,
    bodyMarkdown: welcomeBoxMessage(c),
    imageId: c.imageId ?? "",
    imageAlt: c.imageAlt ?? "",
    imageFit: c.imageFit ?? "cover",
  };
}

/** The stored box; the image's alt text and fit only with an image. */
export function welcomeBoxFormToContent(
  b: z.output<typeof welcomeBoxFormSchema>,
): CampaignLocaleContent {
  return {
    lang: b.lang,
    bodyMarkdown: b.bodyMarkdown,
    ...(b.imageId ? { imageId: b.imageId, imageAlt: b.imageAlt, imageFit: b.imageFit } : {}),
  };
}

const validDate = (date: string, time: string) =>
  !date || !Number.isNaN(zonedToInstant(date, time)?.getTime());

export const campaignDetailsFormSchema = z
  .object({
    label,
    internalNotes,
    startDate: z.string(),
    startTime: z.string(),
    endDate: z.string(),
    endTime: z.string(),
    /** Locale to its box, or null for none. */
    boxes: z.record(z.string(), welcomeBoxFormSchema.nullable()),
  })
  .refine((f) => validDate(f.startDate, f.startTime), {
    message:
      "Not a valid UK date and time (on the day the clocks go forward, 01:00–01:59 doesn't exist)",
    path: ["startDate"],
  })
  .refine((f) => validDate(f.endDate, f.endTime), {
    message:
      "Not a valid UK date and time (on the day the clocks go forward, 01:00–01:59 doesn't exist)",
    path: ["endDate"],
  })
  .refine(
    (f) =>
      !f.startDate ||
      !f.endDate ||
      zonedToInstant(f.startDate, f.startTime)! < zonedToInstant(f.endDate, f.endTime)!,
    { message: "Must be after the start", path: ["endDate"] },
  );
export type CampaignDetailsFormValues = z.input<typeof campaignDetailsFormSchema>;

export function campaignToDetailsForm(c: Campaign): CampaignDetailsFormValues {
  const start = instantToZoned(c.validFrom);
  const end = instantToZoned(c.validUntil);
  return {
    label: c.label,
    internalNotes: c.internalNotes,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    boxes: Object.fromEntries(
      WEBAPP_LOCALES.map(({ code }) => {
        const box = c.content[code];
        return [code, box ? contentToWelcomeBoxForm(box) : null];
      }),
    ),
  };
}

/**
 * The fields the router's update takes, from the details form. A date the editor didn't change
 * keeps its stored instant, so saving other fields never moves it (seconds, or the hour that
 * happens twice when the clocks go back). Likewise a box the editor didn't change stays as stored,
 * even with a headline from before CAMP-16; an edited one is saved without it.
 */
export function detailsFormToFields(
  values: z.output<typeof campaignDetailsFormSchema>,
  original?: Pick<Campaign, "validFrom" | "validUntil" | "content">,
) {
  const keepOr = (stored: Date | undefined, date: string, time: string) => {
    const shown = instantToZoned(stored);
    return stored && shown.date === date && shown.time === time
      ? stored
      : zonedToInstant(date, time);
  };
  const content = { ...original?.content };
  for (const { code } of WEBAPP_LOCALES) {
    const box = values.boxes[code];
    const stored = content[code];
    if (!box) delete content[code];
    else if (!stored || !sameBox(contentToWelcomeBoxForm(stored), box))
      content[code] = welcomeBoxFormToContent(box);
  }
  return {
    label: values.label,
    internalNotes: values.internalNotes,
    validFrom: keepOr(original?.validFrom, values.startDate, values.startTime),
    validUntil: keepOr(original?.validUntil, values.endDate, values.endTime),
    content,
  };
}

const sameBox = (a: WelcomeBoxFormValues, b: WelcomeBoxFormValues) =>
  (Object.keys(a) as Array<keyof WelcomeBoxFormValues>).every((k) => a[k] === b[k]);
