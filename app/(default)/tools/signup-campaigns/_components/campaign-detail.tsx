"use client";

import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  QrCodeIcon,
  CirclePauseIcon,
  PlayIcon,
  SaveIcon,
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
import QrCodeDialog from "./qr-code-dialog";
import RelativeTime from "./relative-time";
import SignupCount, { CountedAt, useSignupCounts } from "./signup-count";
import StateBadge from "./state-badge";
import { useCampaignsStatus } from "./use-campaigns-status";
import { useNow } from "./use-now";

const stateText = {
  active: "text-emerald-800",
  scheduled: "text-sky-800",
  draft: "text-slate-600",
  expired: "text-amber-800",
  archived: "text-slate-600",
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

/** One cell of the header's facts row. */
function Fact(props: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "min-w-0 bg-white px-5 py-3 text-sm sm:px-6",
        props.wide && "col-span-2 sm:col-span-1",
      )}
    >
      <dt className="mb-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {props.label}
      </dt>
      <dd className="min-w-0">{props.children}</dd>
    </div>
  );
}

/** A label and value, for an archived campaign's read-only details. */
function Row(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-3 text-sm">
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
  const signupCounts = useSignupCounts(ready);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [showQr, setShowQr] = useState(false);
  // Status changes and archiving save only themselves: wait until the details are saved or discarded.
  const [editing, setEditing] = useState(false);
  const onDirtyChange = useCallback((dirty: boolean) => setEditing(dirty), []);
  const now = useNow();
  // The details form's save, so the header's Save button can show it running.
  const saving = useIsMutating({ mutationKey: api.update.mutationKey() }) > 0;
  // Saving waits for an image upload to finish (the details form checks this too).
  const uploading = useIsMutating({ mutationKey: api.uploadImage.mutationKey() }) > 0;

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
  // An image still uploading is an edit too: archiving or a status change would drop it.
  const pending = editing || uploading;
  const waitForSave = pending ? "Save or discard your changes first" : undefined;
  const change = { key: c.key, expectedRevision: c.revision };

  const historyCard = (
    <aside className="rounded-xl border bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold">History</h3>
      <CampaignHistory campaignKey={c.key} enabled={ready} />
    </aside>
  );

  // Bottom room for the floating unsaved-changes bar, so it never covers the last field.
  return (
    <div className="space-y-6 pb-24">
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

      {/* Header: name and state, the actions, the signup link, and who made and changed it. */}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 max-w-full space-y-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold tracking-tight">{c.label}</h2>
                <StateBadge state={state} />
              </div>
              <p className={cn("text-sm", stateText[state])}>{described.detail}</p>
            </div>
            <div className="flex items-center gap-2">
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
                  <DropdownMenuItem onSelect={() => setShowQr(true)}>QR code…</DropdownMenuItem>
                  {!archived && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        disabled={pending}
                        className="text-destructive focus:text-destructive"
                        onSelect={() => setConfirmArchive(true)}
                      >
                        <ArchiveIcon className="size-4 me-2" /> Archive…
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              {/* Submits the details form; always there, so editing moves nothing. */}
              {!archived && (
                <LoadingButton
                  type="submit"
                  form="campaign-details"
                  variant={editing ? "default" : "outline"}
                  isLoading={saving}
                  disabled={!editing || busy || !ready || uploading}
                  title={editing ? undefined : "No changes to save"}
                >
                  <SaveIcon className="size-4" /> Save
                </LoadingButton>
              )}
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
                  disabled={busy || !ready || pending}
                  title={waitForSave}
                  onClick={() => setStatus.mutate({ ...change, status: "active" })}
                >
                  <PlayIcon className="size-4" /> Activate
                </LoadingButton>
              ) : (
                <LoadingButton
                  variant="outline"
                  isLoading={setStatus.isPending}
                  disabled={busy || !ready || pending}
                  title={waitForSave}
                  onClick={() => setStatus.mutate({ ...change, status: "draft" })}
                >
                  <CirclePauseIcon className="size-4" /> Set to draft
                </LoadingButton>
              )}
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-slate-50 py-1.5 pe-1.5 ps-3">
            <span
              className={cn(
                "min-w-0 grow truncate font-mono text-sm",
                archived && "text-muted-foreground line-through",
              )}
            >
              {displayLink(link)}
            </span>
            <CopyLinkButton link={link} labelled />
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 bg-white"
              onClick={() => setShowQr(true)}
            >
              <QrCodeIcon className="size-4 sm:me-1.5" />
              <span className="sr-only sm:not-sr-only">QR code</span>
            </Button>
            <Button variant="outline" size="sm" className="h-8 shrink-0 bg-white" asChild>
              <a href={link} target="_blank" rel="noreferrer">
                <ExternalLinkIcon className="size-4 sm:me-1.5" />
                <span className="sr-only sm:not-sr-only">Open</span>
              </a>
            </Button>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px border-t bg-slate-200 sm:grid-cols-5">
          <Fact label="Signups" wide>
            <SignupCount counts={signupCounts.data} campaignKey={c.key} />
            <CountedAt counts={signupCounts.data} className="block truncate" />
          </Fact>
          <Fact label="Key">
            <span className="font-mono [overflow-wrap:anywhere]">{c.key}</span>
          </Fact>
          <Fact label="Created">
            <RelativeTime date={c.createdAt} />
            <span className="block truncate text-xs text-muted-foreground">
              {c.createdBy.email}
            </span>
          </Fact>
          <Fact label="Last change">
            <RelativeTime date={c.updatedAt} />
            <span className="block truncate text-xs text-muted-foreground">
              {c.updatedBy.email}
            </span>
          </Fact>
          <Fact label="Revision">{c.revision}</Fact>
        </dl>
      </section>

      {archived ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-xl border bg-white shadow-sm">
            <dl className="divide-y px-5 py-2 sm:px-6">
              <Row label="Name">{c.label}</Row>
              <Row label="Starts">
                {c.validFrom
                  ? `${formatCampaignTime(c.validFrom)} ${CAMPAIGN_TIME_ZONE_LABEL}`
                  : "No start date"}
              </Row>
              <Row label="Ends">
                {c.validUntil
                  ? `${formatCampaignTime(c.validUntil)} ${CAMPAIGN_TIME_ZONE_LABEL}`
                  : "No end date"}
              </Row>
              <Row label="Notes">
                <span className="whitespace-pre-wrap">{c.internalNotes || "—"}</span>
              </Row>
            </dl>
          </section>
          {historyCard}
        </div>
      ) : (
        // The welcome box first, then the schedule and notes with the history beside them.
        <DetailsForm
          key={c.key}
          campaign={c}
          disabled={!ready || busy}
          onReload={refresh}
          onDirtyChange={onDirtyChange}
          aside={historyCard}
        />
      )}

      <QrCodeDialog campaignKey={c.key} link={link} open={showQr} onOpenChange={setShowQr} />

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
