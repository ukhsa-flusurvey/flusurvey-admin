"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceStrict } from "date-fns";
import { RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import LoadingButton from "@/components/loading-button";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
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
import WelcomeBoxFields from "./welcome-box-fields";

type Output = z.output<typeof campaignDetailsFormSchema>;

/** A small pill button that fills in a date. */
function QuickPick(props: { disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-7 rounded-full px-2.5 text-xs font-normal"
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </Button>
  );
}

/** When an active campaign runs, given its dates; nothing for invalid dates (the form says why). */
function runsFor(start: Date | undefined, end: Date | undefined) {
  const valid = (d: Date | undefined) => !d || !Number.isNaN(d.getTime());
  if (!valid(start) || !valid(end)) return undefined;
  if (start && end)
    return start < end ? `Runs for ${formatDistanceStrict(start, end)}.` : undefined;
  if (start)
    return "No end date: runs from its start until someone sets it back to draft or archives it.";
  if (end) return "No start date: runs from when it's activated until its end.";
  return "No dates: runs from when it's activated until someone sets it back to draft or archives it.";
}

/**
 * Schedule, name, notes and welcome box of a campaign that isn't archived, saved from a bar that
 * shows when edited.
 */
export default function DetailsForm(props: {
  campaign: Campaign;
  disabled?: boolean;
  onReload: () => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Shown beside the schedule and notes on wide screens (the campaign's history). */
  aside?: ReactNode;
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
  // An image still uploading isn't in the form yet: saving would leave it out, and discarding
  // would be undone when it arrives. It counts as an edit to the revision the editor started from.
  const uploading =
    useIsMutating({ mutationKey: trpc.ext["signup-campaigns"].uploadImage.mutationKey() }) > 0;
  useEffect(() => {
    // Only a newer revision: the campaign passed in can lag behind the one just saved here.
    if (!dirty && !uploading && props.campaign.revision > base.revision) setBase(props.campaign);
  }, [dirty, uploading, props.campaign, base]);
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
        await queryClient.invalidateQueries({
          queryKey: trpc.ext["signup-campaigns"].pathKey(),
        });
      },
    }),
  );
  const conflict = update.error?.data?.code === "CONFLICT";
  const [discards, setDiscards] = useState(0);

  // Ask before leaving with unsaved changes (an image still uploading counts): closing or
  // reloading the page, and following a link in this tab (the breadcrumb, the toolbar's exit
  // button), which Next.js handles without unloading.
  const unsaved = dirty || uploading;
  useEffect(() => {
    if (!unsaved) return;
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
  }, [unsaved]);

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
    setDates("end", {
      date: addToUkDate(instantToZoned(from).date, add),
      time: "23:59",
    });
  };
  const disabled = props.disabled || update.isPending;
  const errors = form.formState.errors;
  const [startDate, startTime, endDate, endTime] = form.watch([
    "startDate",
    "startTime",
    "endDate",
    "endTime",
  ]);
  const runs = runsFor(zonedToInstant(startDate, startTime), zonedToInstant(endDate, endTime));

  return (
    <Form {...form}>
      <form
        id="campaign-details"
        className="space-y-6"
        onSubmit={form.handleSubmit((v) => {
          if (uploading) return;
          update.mutate({
            key: base.key,
            expectedRevision: base.revision,
            ...detailsFormToFields(v, base),
          });
        })}
      >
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
                disabled={uploading}
                onClick={() => {
                  update.reset();
                  form.reset(values);
                  setDiscards((n) => n + 1);
                  props.onReload();
                }}
              >
                <RefreshCwIcon className="size-4 me-1.5" /> Reload
              </Button>
            )}
          </div>
        )}

        {/* What participants see first, with room for the editor beside its preview. */}
        {/* Remounted on Discard, so an upload's error goes along with the edits. */}
        <WelcomeBoxFields key={discards} form={form} disabled={disabled} />

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-xl border bg-white shadow-sm">
            <fieldset
              className="min-w-0 space-y-3 border-b px-5 pt-5 pb-6 sm:px-6"
              disabled={disabled}
            >
              <div>
                <legend className="text-base font-semibold">Schedule</legend>
                <p className="text-sm text-muted-foreground">
                  Dates and times in {CAMPAIGN_TIME_ZONE_LABEL}.
                </p>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <label htmlFor="campaign-start" className="w-10 text-sm text-muted-foreground">
                    From
                  </label>
                  <DateTimeField
                    id="campaign-start"
                    placeholder="No start date"
                    defaultTime="00:00"
                    disabled={disabled}
                    invalid={!!errors.startDate}
                    value={{ date: startDate, time: startTime }}
                    onChange={(v) => setDates("start", v)}
                  />
                  <QuickPick
                    disabled={disabled}
                    onClick={() => setDates("start", instantToZoned(new Date()))}
                  >
                    Now
                  </QuickPick>
                </div>
                {errors.startDate && (
                  <p className="mt-1.5 text-sm font-medium text-destructive sm:ps-[52px]">
                    {errors.startDate.message}
                  </p>
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <label htmlFor="campaign-end" className="w-10 text-sm text-muted-foreground">
                    Until
                  </label>
                  <DateTimeField
                    id="campaign-end"
                    placeholder="No end date"
                    defaultTime="23:59"
                    disabled={disabled}
                    invalid={!!errors.endDate}
                    value={{ date: endDate, time: endTime }}
                    onChange={(v) => setDates("end", v)}
                  />
                  <div className="flex gap-1.5">
                    {(
                      [
                        ["+2 weeks", { days: 14 }],
                        ["+1 month", { months: 1 }],
                        ["+3 months", { months: 3 }],
                      ] as const
                    ).map(([label, add]) => (
                      <QuickPick key={label} disabled={disabled} onClick={() => endIn(add)}>
                        {label}
                      </QuickPick>
                    ))}
                  </div>
                </div>
                {errors.endDate && (
                  <p className="mt-1.5 text-sm font-medium text-destructive sm:ps-[52px]">
                    {errors.endDate.message}
                  </p>
                )}
              </div>
              {/* Keeps its line when empty, so setting both dates doesn't move the form. */}
              <p className="min-h-5 text-sm text-muted-foreground">{runs}</p>
            </fieldset>

            <div className="space-y-5 px-5 pt-5 pb-6 sm:px-6">
              <div>
                <h3 className="text-base font-semibold">About</h3>
                <p className="text-sm text-muted-foreground">
                  For the research team; participants don&apos;t see any of this.
                </p>
              </div>
              <FormField
                control={form.control}
                name="label"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} disabled={disabled} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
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
            </div>
          </section>
          {props.aside}
        </div>

        {/* Floats over the page with unsaved changes, so showing it moves nothing. */}
        {dirty && (
          <div
            role="region"
            aria-label="Unsaved changes"
            className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-xl items-center justify-between gap-4 rounded-xl bg-slate-900 py-3 pe-3 ps-5 text-white shadow-2xl ring-1 ring-black/10 animate-in fade-in-0 slide-in-from-bottom-4"
          >
            <div className="min-w-0 text-sm">
              <p className="font-medium">Unsaved changes</p>
              <p className="hidden text-xs text-slate-300 sm:block">
                Save or discard them to activate, set to draft or archive.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-white hover:bg-white/10 hover:text-white"
                disabled={update.isPending || uploading}
                onClick={() => {
                  update.reset();
                  form.reset(values);
                  setDiscards((n) => n + 1);
                }}
              >
                Discard
              </Button>
              <LoadingButton
                type="submit"
                size="sm"
                isLoading={update.isPending}
                disabled={uploading}
              >
                Save changes
              </LoadingButton>
            </div>
          </div>
        )}
      </form>
    </Form>
  );
}
