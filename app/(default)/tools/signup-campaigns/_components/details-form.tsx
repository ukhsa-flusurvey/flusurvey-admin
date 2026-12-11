"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import LoadingButton from "@/components/loading-button";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addToUkDate,
  CAMPAIGN_TIME_ZONE_LABEL,
  instantToZoned,
  zonedToInstant,
} from "@/lib/signup-campaigns/display";
import {
  campaignDetailsFormSchema,
  campaignToDetailsForm,
  detailsFormToFields,
  type CampaignDetailsFormValues,
} from "@/lib/signup-campaigns/form";
import type { Campaign } from "@/lib/signup-campaigns/schemas";
import { useTRPC } from "@/lib/trpc/client";
import DateTimeField from "./date-time-field";

type Output = z.output<typeof campaignDetailsFormSchema>;

/** Name, dates and notes of a campaign that isn't archived, saved from a bar that shows when edited. */
export default function DetailsForm(props: {
  campaign: Campaign;
  disabled?: boolean;
  onReload: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The revision the editor started from. A newer one (from a refetch) replaces it only while
  // nothing is edited, so a refetch never wipes edits, and saving them checks against what the
  // editor saw (a conflict, if someone else saved meanwhile).
  const [base, setBase] = useState(props.campaign);
  const values = useMemo(() => campaignToDetailsForm(base), [base]);
  const form = useForm<CampaignDetailsFormValues, unknown, Output>({
    resolver: zodResolver(campaignDetailsFormSchema),
    values,
  });
  const dirty = form.formState.isDirty;
  useEffect(() => {
    // Only a newer revision: the campaign passed in can lag behind the one just saved here.
    if (!dirty && props.campaign.revision > base.revision) setBase(props.campaign);
  }, [dirty, props.campaign, base]);
  const { onDirtyChange } = props;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const update = useMutation(
    trpc.ext["signup-campaigns"].update.mutationOptions({
      onSuccess: async (saved) => {
        toast.success("Changes saved");
        // The page gets the saved revision at once, so Activate right after a save sends the right one.
        queryClient.setQueryData(
          trpc.ext["signup-campaigns"].get.queryKey({ key: saved.key }),
          saved,
        );
        setBase(saved);
        form.reset(campaignToDetailsForm(saved));
        await queryClient.invalidateQueries({ queryKey: trpc.ext["signup-campaigns"].pathKey() });
      },
    }),
  );
  const conflict = update.error?.data?.code === "CONFLICT";

  // Ask before leaving with unsaved changes: closing or reloading the page, and following a link
  // in this tab (the breadcrumb, the toolbar's exit button), which Next.js handles without unloading.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      const newTab =
        e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank";
      if (newTab || a.origin !== window.location.origin || a.pathname === window.location.pathname)
        return;
      if (!window.confirm("Leave without saving your changes?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const setDates = (field: "start" | "end", v: { date: string; time: string }) => {
    form.setValue(`${field}Date`, v.date, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });
    form.setValue(`${field}Time`, v.time, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });
  };
  /** Ends a while after the start (or after today, for a start in the past), on the UK calendar. */
  const endIn = (add: { days?: number; months?: number }) => {
    const start = zonedToInstant(form.getValues("startDate"), form.getValues("startTime"));
    const from = start && start > new Date() ? start : new Date();
    setDates("end", { date: addToUkDate(instantToZoned(from).date, add), time: "23:59" });
  };
  const disabled = props.disabled || update.isPending;
  const errors = form.formState.errors;

  return (
    <Form {...form}>
      <form
        id="campaign-details"
        className="space-y-6"
        onSubmit={form.handleSubmit((v) =>
          update.mutate({
            key: base.key,
            expectedRevision: base.revision,
            ...detailsFormToFields(v, base),
          }),
        )}
      >
        <FormField
          control={form.control}
          name="label"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input {...field} disabled={disabled} />
              </FormControl>
              <FormDescription>
                For the research team; participants don&apos;t see it.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="text-sm font-medium">Dates</legend>
          <p className="-mt-2 text-sm text-muted-foreground">
            In {CAMPAIGN_TIME_ZONE_LABEL}. Without dates, an active campaign is live until someone
            sets it back to draft or archives it.
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="campaign-start" className="text-sm text-slate-700">
                Starts
              </label>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                disabled={disabled}
                onClick={() => setDates("start", instantToZoned(new Date()))}
              >
                Now
              </Button>
            </div>
            <DateTimeField
              id="campaign-start"
              placeholder="No start date"
              defaultTime="00:00"
              disabled={disabled}
              invalid={!!errors.startDate}
              value={{ date: form.watch("startDate"), time: form.watch("startTime") }}
              onChange={(v) => setDates("start", v)}
            />
            {errors.startDate && (
              <p className="text-sm font-medium text-destructive">{errors.startDate.message}</p>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="campaign-end" className="text-sm text-slate-700">
                Ends
              </label>
              <div className="flex gap-3">
                {(
                  [
                    ["+2 weeks", { days: 14 }],
                    ["+1 month", { months: 1 }],
                    ["+3 months", { months: 3 }],
                  ] as const
                ).map(([label, add]) => (
                  <Button
                    key={label}
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0"
                    disabled={disabled}
                    onClick={() => endIn(add)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            <DateTimeField
              id="campaign-end"
              placeholder="No end date"
              defaultTime="23:59"
              disabled={disabled}
              invalid={!!errors.endDate}
              value={{ date: form.watch("endDate"), time: form.watch("endTime") }}
              onChange={(v) => setDates("end", v)}
            />
            {errors.endDate ? (
              <p className="text-sm font-medium text-destructive">{errors.endDate.message}</p>
            ) : (
              <p className="text-sm text-muted-foreground">The campaign stops at this time.</p>
            )}
          </div>
        </fieldset>

        <FormField
          control={form.control}
          name="internalNotes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  rows={3}
                  disabled={disabled}
                  placeholder="Where and how the link is shared"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {update.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <p className="grow">
              {conflict
                ? "Someone else changed this campaign while you were editing. Reload to see their version; your changes here will be lost."
                : update.error.message}
            </p>
            {conflict && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  update.reset();
                  form.reset(values);
                  props.onReload();
                }}
              >
                <RefreshCwIcon className="size-4 me-1.5" /> Reload
              </Button>
            )}
          </div>
        )}

        {/* Shows only with unsaved changes, and stays in view while scrolling. */}
        {dirty && (
          <div className="sticky bottom-4 z-20 flex items-center justify-between gap-3 rounded-lg border bg-slate-900 px-4 py-3 text-white shadow-lg">
            <span className="text-sm">Unsaved changes</span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-white hover:bg-white/10 hover:text-white"
                disabled={update.isPending}
                onClick={() => {
                  update.reset();
                  form.reset(values);
                }}
              >
                Discard
              </Button>
              <LoadingButton type="submit" size="sm" isLoading={update.isPending}>
                Save changes
              </LoadingButton>
            </div>
          </div>
        )}
      </form>
    </Form>
  );
}
