"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRightIcon, MegaphoneIcon, PlusIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { displayLink, signupLink } from "@/lib/signup-campaigns/display";
import { getCampaignState, type CampaignState } from "@/lib/signup-campaigns/model";
import { useTRPC } from "@/lib/trpc/client";
import CopyLinkButton from "./copy-link-button";
import NewCampaignDialog from "./new-campaign-dialog";
import RelativeTime from "./relative-time";
import StateBadge from "./state-badge";
import { useCampaignsStatus } from "./use-campaigns-status";
import { useNow } from "./use-now";

type Filter = "all" | CampaignState;
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Live" },
  { id: "scheduled", label: "Scheduled" },
  { id: "draft", label: "Drafts" },
  { id: "expired", label: "Expired" },
  { id: "archived", label: "Archived" },
];

function Validity(props: { validFrom?: Date; validUntil?: Date; state: CampaignState; now: Date }) {
  const { validFrom, validUntil, state, now } = props;
  if (state === "archived") return <span className="text-muted-foreground">—</span>;
  if (validFrom && validFrom > now)
    return <RelativeTime date={validFrom} now={now} prefix="Starts " />;
  if (validUntil)
    return (
      <RelativeTime date={validUntil} now={now} prefix={validUntil < now ? "Ended " : "Ends "} />
    );
  if (validFrom) return <RelativeTime date={validFrom} now={now} prefix="Started " />;
  return <span className="text-muted-foreground">No dates</span>;
}

export default function CampaignList() {
  const trpc = useTRPC();
  const router = useRouter();
  const { ready, webappUrl } = useCampaignsStatus();
  const list = useQuery(
    trpc.ext["signup-campaigns"].list.queryOptions(undefined, { enabled: ready }),
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);

  // States at the time now, updated every minute, so campaigns move between tabs when they start or end.
  const now = useNow();
  const campaigns = useMemo(
    () => (list.data ?? []).map((c) => ({ ...c, state: getCampaignState(c, now) })),
    [list.data, now],
  );
  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: 0,
      active: 0,
      scheduled: 0,
      draft: 0,
      expired: 0,
      archived: 0,
    };
    for (const x of campaigns) {
      c[x.state]++;
      if (x.state !== "archived") c.all++;
    }
    return c;
  }, [campaigns]);
  const query = search.trim().toLowerCase();
  const shown = campaigns.filter(
    (c) =>
      (filter === "all" ? c.state !== "archived" : c.state === filter) &&
      (!query || c.key.includes(query) || c.label.toLowerCase().includes(query)),
  );
  const open = (key: string) => router.push(`/tools/signup-campaigns/${key}`);

  return (
    <section className="rounded-xl border bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Campaigns</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Each campaign has its own signup link. Accounts that sign up through it while it&apos;s
            live get its flag.
          </p>
        </div>
        <Button onClick={() => setCreating(true)} disabled={!ready}>
          <PlusIcon className="size-4 me-1.5" /> New campaign
        </Button>
      </header>

      {campaigns.length > 0 && (
        <div className="flex flex-col gap-3 border-t px-5 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Filter by state" className="-mx-1 flex gap-1 overflow-x-auto">
            {FILTERS.filter((f) => f.id === "all" || counts[f.id] > 0 || filter === f.id).map(
              (f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    filter === f.id
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  {f.label}
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      filter === f.id ? "text-slate-300" : "text-slate-400",
                    )}
                  >
                    {counts[f.id]}
                  </span>
                </button>
              ),
            )}
          </nav>
          <div className="relative lg:w-72">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or key"
              aria-label="Search campaigns"
              className="pl-9"
            />
          </div>
        </div>
      )}

      <div className="border-t">
        {list.error && (
          <p role="alert" className="m-5 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
            {list.error.message}
          </p>
        )}
        {ready && list.isPending && (
          <div className="space-y-3 p-6" aria-label="Loading campaigns">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
        )}
        {list.data && campaigns.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-xl bg-[#FADBE4] text-[#B91848]">
              <MegaphoneIcon className="size-6" />
            </div>
            <h3 className="text-lg font-semibold">No campaigns yet</h3>
            <p className="max-w-sm text-sm text-muted-foreground">
              Create a campaign to give an event, a partner or a poster its own signup link, and see
              which accounts came through it.
            </p>
            <Button className="mt-2" onClick={() => setCreating(true)}>
              <PlusIcon className="size-4 me-1.5" /> New campaign
            </Button>
          </div>
        )}
        {campaigns.length > 0 && shown.length === 0 && (
          <div className="px-6 py-12 text-center text-sm text-muted-foreground">
            No campaigns match.{" "}
            <button
              type="button"
              className="font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
            >
              Show all
            </button>
          </div>
        )}

        {shown.length > 0 && (
          <>
            {/* Wide screens: a table whose rows open the campaign. */}
            <Table className="hidden md:table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="ps-6">Campaign</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Last change</TableHead>
                  <TableHead className="w-24 pe-6" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((c) => (
                  <TableRow
                    key={c.key}
                    className="group cursor-pointer"
                    onClick={() => open(c.key)}
                  >
                    <TableCell className="ps-6">
                      <Link
                        href={`/tools/signup-campaigns/${c.key}`}
                        className="font-medium text-foreground hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {c.label}
                      </Link>
                      <span className="block font-mono text-xs text-muted-foreground">{c.key}</span>
                    </TableCell>
                    <TableCell>
                      <StateBadge state={c.state} />
                    </TableCell>
                    <TableCell className="text-sm">
                      <Validity
                        validFrom={c.validFrom}
                        validUntil={c.validUntil}
                        state={c.state}
                        now={now}
                      />
                    </TableCell>
                    <TableCell className="text-sm">
                      <RelativeTime date={c.updatedAt} />
                      <span className="block text-xs text-muted-foreground">
                        {c.updatedBy.email}
                      </span>
                    </TableCell>
                    <TableCell className="pe-6">
                      <div className="flex items-center justify-end gap-1">
                        <CopyLinkButton link={signupLink(webappUrl, c.key)} />
                        <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Narrow screens: one card per campaign. */}
            <ul className="divide-y md:hidden">
              {shown.map((c) => (
                <li key={c.key} className="flex items-center gap-2 px-5 py-4">
                  <Link
                    href={`/tools/signup-campaigns/${c.key}`}
                    className="min-w-0 grow space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{c.label}</span>
                      <StateBadge state={c.state} />
                    </div>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {displayLink(signupLink(webappUrl, c.key))}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      <Validity
                        validFrom={c.validFrom}
                        validUntil={c.validUntil}
                        state={c.state}
                        now={now}
                      />
                    </span>
                  </Link>
                  <CopyLinkButton link={signupLink(webappUrl, c.key)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <NewCampaignDialog open={creating} onOpenChange={setCreating} webappUrl={webappUrl} />
    </section>
  );
}
