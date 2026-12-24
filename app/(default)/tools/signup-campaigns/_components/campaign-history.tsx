"use client";

import { useQuery } from "@tanstack/react-query";
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, PlusIcon, UploadIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc/client";
import RelativeTime from "./relative-time";

const changes: Record<string, { verb: string; icon: ReactNode; tone: string }> = {
  create: {
    verb: "created the campaign",
    icon: <PlusIcon className="size-3" />,
    tone: "bg-emerald-100 text-emerald-700",
  },
  update: {
    verb: "edited",
    icon: <PencilIcon className="size-3" />,
    tone: "bg-sky-100 text-sky-700",
  },
  archive: {
    verb: "archived the campaign",
    icon: <ArchiveIcon className="size-3" />,
    tone: "bg-slate-200 text-slate-700",
  },
  restore: {
    verb: "restored the campaign as a draft",
    icon: <ArchiveRestoreIcon className="size-3" />,
    tone: "bg-amber-100 text-amber-700",
  },
  import: {
    verb: "imported the campaign",
    icon: <UploadIcon className="size-3" />,
    tone: "bg-violet-100 text-violet-700",
  },
};

const inWords = (list: string[]) =>
  list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];

/** "edited the label and end date"; activating shows as such. */
function describe(changeType: string, changed: string[], status: string) {
  if (changeType === "import" && changed.length) {
    return `imported changes to the ${inWords(changed)}`;
  }
  if (changeType !== "update") return changes[changeType]?.verb ?? changeType;
  if (changed.length === 1 && changed[0] === "status") {
    return status === "active" ? "activated the campaign" : "set the campaign back to draft";
  }
  const fields = changed.filter((f) => f !== "status");
  if (!fields.length) return "saved without changes";
  return `edited the ${inWords(fields)}`;
}

/** How many changes show before "Show all". */
const FIRST = 5;

/** The campaign's changes, newest first, as a compact timeline for the side column. */
export default function CampaignHistory(props: { campaignKey: string; enabled: boolean }) {
  const trpc = useTRPC();
  const [all, setAll] = useState(false);
  const revisions = useQuery(
    trpc.ext["signup-campaigns"].revisions.queryOptions(
      { key: props.campaignKey },
      { enabled: props.enabled },
    ),
  );

  if (revisions.error) return <p className="text-sm text-red-700">{revisions.error.message}</p>;
  if (!revisions.data) return <div className="h-24 animate-pulse rounded-md bg-slate-100" />;

  const shown = all ? revisions.data : revisions.data.slice(0, FIRST);
  return (
    <>
      <ol className="relative space-y-4 before:absolute before:inset-y-2 before:left-[11px] before:w-px before:bg-slate-200">
        {shown.map((r) => {
          const c = changes[r.changeType] ?? changes.update;
          return (
            <li key={r.revision} className="relative flex gap-3">
              <span
                className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${c.tone}`}
              >
                {c.icon}
              </span>
              <div className="min-w-0 text-sm">
                <p className="break-words">
                  <span className="font-medium">{r.changedBy.email || r.changedBy.id}</span>{" "}
                  {describe(r.changeType, r.changed, r.snapshot.status)}
                </p>
                <p className="text-xs text-muted-foreground">
                  <RelativeTime date={r.changedAt} /> · revision {r.revision}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {revisions.data.length > FIRST && (
        <Button
          // The card can sit inside the campaign's details form; this must not submit it.
          type="button"
          variant="link"
          size="sm"
          className="mt-3 h-auto p-0"
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `Show all ${revisions.data.length} changes`}
        </Button>
      )}
    </>
  );
}
