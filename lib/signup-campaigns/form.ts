import { z } from "zod";
import { instantToZoned, zonedToInstant } from "./display";
import { CAMPAIGN_KEY_MAX_LENGTH, CAMPAIGN_KEY_PATTERN, type Campaign } from "./schemas";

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
  };
}

/**
 * The fields the router's update takes, from the details form. A date the editor didn't change
 * keeps its stored instant, so saving other fields never moves it (seconds, or the hour that
 * happens twice when the clocks go back).
 */
export function detailsFormToFields(
  values: z.output<typeof campaignDetailsFormSchema>,
  original?: Pick<Campaign, "validFrom" | "validUntil">,
) {
  const keepOr = (stored: Date | undefined, date: string, time: string) => {
    const shown = instantToZoned(stored);
    return stored && shown.date === date && shown.time === time
      ? stored
      : zonedToInstant(date, time);
  };
  return {
    label: values.label,
    internalNotes: values.internalNotes,
    validFrom: keepOr(original?.validFrom, values.startDate, values.startTime),
    validUntil: keepOr(original?.validUntil, values.endDate, values.endTime),
  };
}
