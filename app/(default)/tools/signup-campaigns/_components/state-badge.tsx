import { cn } from "@/lib/utils";
import type { CampaignState } from "@/lib/signup-campaigns/model";

export const stateStyles: Record<CampaignState, { label: string; badge: string; dot: string }> = {
  active: {
    label: "Live",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
    dot: "bg-emerald-500",
  },
  scheduled: {
    label: "Scheduled",
    badge: "bg-sky-50 text-sky-800 ring-sky-600/20",
    dot: "bg-sky-500",
  },
  draft: {
    label: "Draft",
    badge: "bg-slate-100 text-slate-700 ring-slate-500/20",
    dot: "bg-slate-400",
  },
  expired: {
    label: "Expired",
    badge: "bg-amber-50 text-amber-800 ring-amber-600/20",
    dot: "bg-amber-500",
  },
  archived: {
    label: "Archived",
    badge: "bg-slate-100 text-slate-500 ring-slate-400/20",
    dot: "bg-slate-300",
  },
};

export default function StateBadge(props: { state: CampaignState; className?: string }) {
  const s = stateStyles[props.state];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap",
        s.badge,
        props.className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
    </span>
  );
}
