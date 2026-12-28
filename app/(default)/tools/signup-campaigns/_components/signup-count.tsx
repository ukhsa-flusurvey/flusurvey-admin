"use client";

import { useQuery } from "@tanstack/react-query";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import RelativeTime from "./relative-time";

/** Signups per campaign key; the server counts at most every few minutes. */
export function useSignupCounts(enabled: boolean) {
  const trpc = useTRPC();
  return useQuery(
    trpc.ext["signup-campaigns"].signupCounts.queryOptions(undefined, {
      enabled,
      staleTime: 60_000,
      // A list or campaign page left open shows new signups too (paused in a hidden tab).
      refetchInterval: 60_000,
    }),
  );
}

type Counts = ReturnType<typeof useSignupCounts>["data"];

export const signupsText = (n: number) => `${n} ${n === 1 ? "signup" : "signups"}`;

/**
 * One campaign's signups: the number (or "12 signups" when `words`), a placeholder of the same
 * height while counting, and a dash with the reason when counts aren't available.
 */
export default function SignupCount(props: {
  counts: Counts;
  campaignKey: string;
  words?: boolean;
  className?: string;
}) {
  const { counts, campaignKey, words, className } = props;
  if (!counts) {
    return (
      <span
        aria-label="Counting signups"
        className={cn(
          "inline-block h-4 w-6 animate-pulse rounded bg-slate-100 align-middle",
          className,
        )}
      />
    );
  }
  if (counts.state === "unavailable") {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn("text-muted-foreground", className)}>
            {words ? "Signups unavailable" : "—"}
          </span>
        </TooltipTrigger>
        <TooltipContent>{counts.reason}</TooltipContent>
      </Tooltip>
    );
  }
  const n = counts.counts.get(campaignKey) ?? 0;
  return <span className={cn("tabular-nums", className)}>{words ? signupsText(n) : n}</span>;
}

/** When the counts were made, for showing under them; an empty line of its height until then. */
export function CountedAt(props: { counts: Counts; className?: string }) {
  if (props.counts?.state !== "ok") return <span className={cn("block h-4", props.className)} />;
  return (
    <RelativeTime
      date={props.counts.countedAt}
      prefix="Counted "
      className={cn("text-xs text-muted-foreground", props.className)}
    />
  );
}
