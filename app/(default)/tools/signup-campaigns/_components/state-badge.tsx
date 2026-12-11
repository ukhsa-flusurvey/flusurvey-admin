import {
  ArchiveIcon,
  CalendarClockIcon,
  CalendarX2Icon,
  PencilLineIcon,
  RadioIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CampaignState } from "@/lib/signup-campaigns/model";

// Each state has its own icon, so the badges differ by shape as well as colour. Only Live is
// solid: it's the state that matters most when scanning the list.
export const stateStyles: Record<
  CampaignState,
  { label: string; badge: string; icon: LucideIcon }
> = {
  active: {
    label: "Live",
    badge: "bg-emerald-600 text-white",
    icon: RadioIcon,
  },
  scheduled: {
    label: "Scheduled",
    badge: "bg-sky-100 text-sky-800",
    icon: CalendarClockIcon,
  },
  draft: {
    label: "Draft",
    badge: "bg-slate-100 text-slate-700",
    icon: PencilLineIcon,
  },
  expired: {
    label: "Expired",
    badge: "bg-amber-100 text-amber-900",
    icon: CalendarX2Icon,
  },
  archived: {
    label: "Archived",
    badge: "bg-slate-100 text-slate-500",
    icon: ArchiveIcon,
  },
};

export default function StateBadge(props: { state: CampaignState; className?: string }) {
  const s = stateStyles[props.state];
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        s.badge,
        props.className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {s.label}
    </span>
  );
}
