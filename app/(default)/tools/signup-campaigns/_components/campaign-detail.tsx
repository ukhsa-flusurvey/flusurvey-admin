"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  CirclePauseIcon,
  PlayIcon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import LoadingButton from "@/components/loading-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CAMPAIGN_TIME_ZONE_LABEL,
  describeCampaignState,
  displayLink,
  formatCampaignTime,
  signupLink,
} from "@/lib/signup-campaigns/display";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import CampaignHistory from "./campaign-history";
import CopyLinkButton, { copyLink } from "./copy-link-button";
import DetailsForm from "./details-form";
import RelativeTime from "./relative-time";
import StateBadge from "./state-badge";
import { useCampaignsStatus } from "./use-campaigns-status";
import { useNow } from "./use-now";

const stateTone = {
  active: "border-emerald-200 bg-emerald-50/60",
  scheduled: "border-sky-200 bg-sky-50/60",
  draft: "border-slate-200 bg-slate-50",
  expired: "border-amber-200 bg-amber-50/60",
  archived: "border-slate-200 bg-slate-100",
} as const;

function Crumbs(props: { current: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href="/tools/signup-campaigns">Signup campaigns</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage className="font-mono">{props.current}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function Fact(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="text-right">{props.children}</dd>
    </div>
  );
}

export default function CampaignDetail(props: { campaignKey: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const api = trpc.ext["signup-campaigns"];
  const { ready, webappUrl } = useCampaignsStatus();
  const campaign = useQuery(api.get.queryOptions({ key: props.campaignKey }, { enabled: ready }));
  const [confirmArchive, setConfirmArchive] = useState(false);
  // Status changes and archiving save only themselves: wait until the details are saved or discarded.
  const [editing, setEditing] = useState(false);
  const onDirtyChange = useCallback((dirty: boolean) => setEditing(dirty), []);
  const now = useNow();

  const refresh = () => queryClient.invalidateQueries({ queryKey: api.pathKey() });
  const after = (message: string) => ({
    onSuccess: async () => {
      toast.success(message);
      await refresh();
    },
    onError: (err: { message: string }) => toast.error(err.message),
  });
  const setStatus = useMutation(api.setStatus.mutationOptions(after("Saved")));
  const archive = useMutation(api.archive.mutationOptions(after("Campaign archived")));
  const restore = useMutation(api.restore.mutationOptions(after("Restored as a draft")));

  // Only without data: a failed refresh keeps the page (and any unsaved edits) and says so below.
  if (campaign.error && !campaign.data) {
    return (
      <div className="space-y-4">
        <Crumbs current={props.campaignKey} />
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {campaign.error.message}
        </p>
      </div>
    );
  }
  if (!campaign.data) {
    return (
      <div className="space-y-4">
        <Crumbs current={props.campaignKey} />
        {ready && <div className="h-48 animate-pulse rounded-xl bg-white/70" />}
      </div>
    );
  }

  const c = campaign.data;
  const link = signupLink(webappUrl, c.key);
  // The state now, for the badge and the sentence alike, updated every minute.
  const described = describeCampaignState(c, now);
  const state = described.state;
  const archived = state === "archived";
  const busy = setStatus.isPending || archive.isPending || restore.isPending;
  const waitForSave = editing ? "Save or discard your changes first" : undefined;
  const change = { key: c.key, expectedRevision: c.revision };

  return (
    <div className="space-y-6">
      <Crumbs current={c.key} />
      {campaign.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="grow">Couldn&apos;t refresh the campaign: {campaign.error.message}</p>
          <Button size="sm" variant="outline" onClick={() => campaign.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {/* Header: what the campaign is, its link, what its state means now, and what to do next. */}
      <section className="rounded-xl border bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-full space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold tracking-tight">{c.label}</h2>
              <StateBadge state={state} />
            </div>
            <div className="flex min-w-0 items-center gap-1 text-sm">
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "inline-flex min-w-0 items-center gap-1 font-mono text-slate-600 hover:text-foreground hover:underline",
                  archived && "line-through",
                )}
              >
                <span className="truncate">{displayLink(link)}</span>
                <ExternalLinkIcon className="size-3.5 shrink-0" />
              </a>
              <CopyLinkButton link={link} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {archived ? (
              <LoadingButton
                isLoading={restore.isPending}
                disabled={busy}
                onClick={() => restore.mutate(change)}
              >
                <ArchiveRestoreIcon className="size-4" /> Restore
              </LoadingButton>
            ) : c.status === "draft" ? (
              <LoadingButton
                isLoading={setStatus.isPending}
                disabled={busy || !ready || editing}
                title={waitForSave}
                onClick={() => setStatus.mutate({ ...change, status: "active" })}
              >
                <PlayIcon className="size-4" /> Activate
              </LoadingButton>
            ) : (
              <LoadingButton
                variant="outline"
                isLoading={setStatus.isPending}
                disabled={busy || !ready || editing}
                title={waitForSave}
                onClick={() => setStatus.mutate({ ...change, status: "draft" })}
              >
                <CirclePauseIcon className="size-4" /> Set to draft
              </LoadingButton>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions" disabled={busy}>
                  <MoreHorizontalIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => copyLink(link)}>
                  Copy signup link
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={link} target="_blank" rel="noreferrer">
                    Open signup page
                  </a>
                </DropdownMenuItem>
                {!archived && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={editing}
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setConfirmArchive(true)}
                    >
                      <ArchiveIcon className="size-4 me-2" /> Archive…
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className={cn("mt-5 rounded-lg border px-4 py-3 text-sm", stateTone[state])}>
          <span className="font-semibold">{described.headline}.</span> {described.detail}
        </div>
        {editing && (
          <p className="mt-2 text-xs text-muted-foreground">
            Save or discard your changes below to activate, set to draft or archive.
          </p>
        )}
      </section>

      <Tabs defaultValue="details">
        <TabsList className="bg-white shadow-sm ring-1 ring-slate-200">
          <TabsTrigger value="details" className="data-[state=active]:bg-slate-100">
            Details
          </TabsTrigger>
          <TabsTrigger value="history" className="data-[state=active]:bg-slate-100">
            History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="details" forceMount className="mt-4 data-[state=inactive]:hidden">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section className="rounded-xl border bg-white p-5 shadow-sm sm:p-6">
              {archived ? (
                <dl className="divide-y">
                  <Fact label="Name">{c.label}</Fact>
                  <Fact label="Starts">
                    {c.validFrom
                      ? `${formatCampaignTime(c.validFrom)} ${CAMPAIGN_TIME_ZONE_LABEL}`
                      : "No start date"}
                  </Fact>
                  <Fact label="Ends">
                    {c.validUntil
                      ? `${formatCampaignTime(c.validUntil)} ${CAMPAIGN_TIME_ZONE_LABEL}`
                      : "No end date"}
                  </Fact>
                  <Fact label="Notes">
                    <span className="whitespace-pre-wrap">{c.internalNotes || "—"}</span>
                  </Fact>
                </dl>
              ) : (
                <DetailsForm
                  key={c.key}
                  campaign={c}
                  disabled={!ready || busy}
                  onReload={refresh}
                  onDirtyChange={onDirtyChange}
                />
              )}
            </section>

            <aside className="h-fit rounded-xl border bg-white p-5 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold">About this campaign</h3>
              <dl className="divide-y">
                <Fact label="Key">
                  <span className="font-mono">{c.key}</span>
                </Fact>
                <Fact label="Created">
                  <RelativeTime date={c.createdAt} />
                  <span className="block text-xs text-muted-foreground">{c.createdBy.email}</span>
                </Fact>
                <Fact label="Last change">
                  <RelativeTime date={c.updatedAt} />
                  <span className="block text-xs text-muted-foreground">{c.updatedBy.email}</span>
                </Fact>
                <Fact label="Revisions">{c.revision}</Fact>
              </dl>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <section className="rounded-xl border bg-white p-5 shadow-sm sm:p-6">
            <h3 className="mb-1 font-semibold">History</h3>
            <p className="mb-6 text-sm text-muted-foreground">
              Every change is kept, newest first.
            </p>
            <CampaignHistory campaignKey={c.key} enabled={ready} />
          </section>
        </TabsContent>
      </Tabs>

      <AlertDialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {c.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Accounts that sign up through its link stop getting the flag within a few minutes,
              once the webapp refreshes its list. The key stays taken, and you can restore the
              campaign later as a draft.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => archive.mutate(change)}
            >
              Archive campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
