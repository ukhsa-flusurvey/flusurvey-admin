"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import LoadingButton from "@/components/loading-button";
import { CampaignWelcomeBox } from "@/components/signup-campaigns/welcome-box";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CAMPAIGN_TIME_ZONE_LABEL,
  describeCampaignState,
  formatCampaignTime,
} from "@/lib/signup-campaigns/display";
import type { Campaign, CampaignRevision } from "@/lib/signup-campaigns/schemas";
import {
  campaignDifferences,
  restoreDifferences,
  toExportedCampaign,
} from "@/lib/signup-campaigns/transfer";
import { useTRPC } from "@/lib/trpc/client";
import CampaignDifferences from "./campaign-differences";
import CampaignRows from "./campaign-rows";
import { campaignImageSrc } from "./image-upload";
import { useNow } from "./use-now";

/** What restoring the version does to the campaign being live, which its dates can change. */
function StateAfter(props: { current: Campaign; old: Campaign }) {
  const { current, old } = props;
  const now = useNow();
  const before = describeCampaignState(current, now);
  const after = describeCampaignState(
    { ...current, validFrom: old.validFrom, validUntil: old.validUntil },
    now,
  );
  if (before.state === after.state) {
    return <>The campaign stays {after.headline.toLowerCase()}.</>;
  }
  return (
    <strong className="font-medium text-amber-800">
      Its dates change the campaign from {before.headline.toLowerCase()} to{" "}
      {after.headline.toLowerCase()}.
    </strong>
  );
}

/** One revision: what it changed, the campaign as it was, and how it differs from now, to restore it. */
export default function RevisionDialog(props: {
  revision: CampaignRevision;
  /** The one before; undefined for the first, or when it is missing. */
  previous?: CampaignRevision;
  /** What happened, such as "alice@example.com edited the notes". */
  summary: string;
  campaign: Campaign;
  /** Why the campaign can't be changed right now. */
  blocked?: string;
  onClose: () => void;
  /** Puts the focus back where the dialog was opened from. */
  returnFocus: () => void;
}) {
  const { revision, previous, campaign, blocked } = props;
  const api = useTRPC().ext["signup-campaigns"];
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("changes");
  const refresh = () => queryClient.invalidateQueries({ queryKey: api.pathKey() });
  const restore = useMutation(
    api.restoreRevision.mutationOptions({
      onSuccess: async () => {
        toast.success(`Revision ${revision.revision} restored`);
        await refresh();
        props.onClose();
      },
      onError: (err) => {
        toast.error(err.message);
        // After a conflict, the comparison shows the campaign as it is now.
        void refresh();
      },
    }),
  );

  const old = revision.snapshot;
  const boxes = Object.entries(old.content);
  const isCurrent = revision.revision === campaign.revision;
  const changes =
    previous && campaignDifferences(toExportedCampaign(previous.snapshot), toExportedCampaign(old));
  const toRestore = restoreDifferences(campaign, old);

  return (
    <Dialog open onOpenChange={(open) => !open && !restore.isPending && props.onClose()}>
      {/* A fixed height, so switching tabs doesn't resize it. */}
      <DialogContent
        className="flex h-[min(40rem,calc(100dvh-2rem))] flex-col sm:max-w-2xl"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          props.returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            Revision {revision.revision}
            {isCurrent && " (current)"}
          </DialogTitle>
          <DialogDescription className="break-words">
            {props.summary}, {formatCampaignTime(revision.changedAt)} {CAMPAIGN_TIME_ZONE_LABEL}
          </DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 grow flex-col">
          <TabsList className="self-start">
            <TabsTrigger value="changes">What changed</TabsTrigger>
            <TabsTrigger value="version">This version</TabsTrigger>
            {!isCurrent && <TabsTrigger value="restore">Restore</TabsTrigger>}
          </TabsList>
          <TabsContent value="changes" className="mt-4 min-h-0 overflow-y-auto">
            {!changes ? (
              <p className="text-sm text-muted-foreground">
                {revision.revision === 1
                  ? "The first version, so there is nothing to compare it with."
                  : "The version before this one is missing, so its changes can't be shown."}
              </p>
            ) : changes.length ? (
              <CampaignDifferences differences={changes} imageSrc={campaignImageSrc} />
            ) : (
              <p className="text-sm text-muted-foreground">Saved without changes.</p>
            )}
          </TabsContent>
          <TabsContent value="version" className="mt-4 min-h-0 space-y-4 overflow-y-auto">
            <CampaignRows campaign={old} status />
            {boxes.length ? (
              boxes.map(([locale, box]) => (
                <CampaignWelcomeBox
                  key={locale}
                  content={box}
                  imageSrc={box.imageId && campaignImageSrc(box.imageId)}
                />
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No welcome box.</p>
            )}
          </TabsContent>
          {!isCurrent && (
            <TabsContent value="restore" className="mt-4 min-h-0 space-y-4 overflow-y-auto">
              {toRestore.length ? (
                <>
                  <p className="text-sm">
                    Restoring makes these changes to the campaign as it is now, as a new revision.{" "}
                    <StateAfter current={campaign} old={old} />
                  </p>
                  <CampaignDifferences differences={toRestore} imageSrc={campaignImageSrc} />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  The name, notes, dates and welcome box are the same now, so there is nothing to
                  restore.
                </p>
              )}
            </TabsContent>
          )}
        </Tabs>
        <DialogFooter className="items-center gap-2">
          {tab === "restore" && blocked && (
            <p className="text-sm text-muted-foreground sm:me-auto">{blocked}</p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={restore.isPending}
            onClick={props.onClose}
          >
            Close
          </Button>
          {tab === "restore" && !isCurrent && (
            <LoadingButton
              type="button"
              isLoading={restore.isPending}
              disabled={!!blocked || !toRestore.length}
              onClick={() =>
                restore.mutate({
                  key: campaign.key,
                  expectedRevision: campaign.revision,
                  revision: revision.revision,
                })
              }
            >
              Restore this version
            </LoadingButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
