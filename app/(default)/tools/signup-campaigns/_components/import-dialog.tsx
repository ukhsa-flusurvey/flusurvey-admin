"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileJsonIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import LoadingButton from "@/components/loading-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { getCampaignState } from "@/lib/signup-campaigns/model";
import type { CampaignExport, ExportedCampaign } from "@/lib/signup-campaigns/schemas";
import type { CampaignImportResult } from "@/lib/signup-campaigns/admin-queries";
import {
  CAMPAIGN_IMPORT_MAX_FILE_BYTES,
  IMPORT_BATCH,
  imagesToSend,
  importedFields,
  inBatches,
  parseCampaignExport,
  type CampaignImportPreview,
} from "@/lib/signup-campaigns/transfer";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";
import CampaignDifferences from "./campaign-differences";
import { countCampaigns } from "./export-dialog";
import { campaignImageSrc } from "./image-upload";
import StateBadge from "./state-badge";
import { useNow } from "./use-now";

const MAX_MB = CAMPAIGN_IMPORT_MAX_FILE_BYTES / 1024 / 1024;

const results: Record<CampaignImportPreview["result"], { label: string; className: string }> = {
  new: { label: "New", className: "text-emerald-700" },
  changed: { label: "Changed", className: "text-sky-700" },
  unchanged: { label: "Unchanged", className: "text-muted-foreground" },
};

const ORDER: CampaignImportPreview["result"][] = ["changed", "new", "unchanged"];

const stateAfterImport = (c: ExportedCampaign, now: Date) => {
  const { status, validFrom, validUntil } = importedFields(c);
  return getCampaignState(
    { status, validFrom, validUntil, archivedAt: c.archived ? now : undefined },
    now,
  );
};

/** "Winter fair (live), Posters and 2 more": live campaigns first. */
function importedNames(campaigns: ExportedCampaign[], now: Date) {
  const named = campaigns
    .map((c) => ({ label: c.label, live: stateAfterImport(c, now) === "active" }))
    .sort((a, b) => Number(b.live) - Number(a.live))
    .map((c) => (c.live ? `${c.label} (live)` : c.label));
  const shown = named.length > 4 ? named.slice(0, 3) : named;
  const rest = named.length - shown.length;
  if (rest) return `${shown.join(", ")} and ${rest} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
}

interface ImportFile {
  name: string;
  content: CampaignExport;
}

/**
 * Imports campaigns from an export file: pick the file, check what it would change per campaign,
 * then import the selected ones. Mount it per opening.
 */
export default function ImportDialog(props: { onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const [file, setFile] = useState<ImportFile>();
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string>();
  const [progress, setProgress] = useState<string>();
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  // Work in progress stops sending once the dialog is gone.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  // Offline, a request fails at once instead of waiting to be sent later, after Stop or closing.
  const sendNow = { networkMode: "always" } as const;
  const checkImage = useMutation(
    trpc.ext["signup-campaigns"].checkImportImage.mutationOptions(sendNow),
  );
  const previewBatch = useMutation(
    trpc.ext["signup-campaigns"].previewImport.mutationOptions(sendNow),
  );
  const importOne = useMutation(
    trpc.ext["signup-campaigns"].importCampaign.mutationOptions(sendNow),
  );

  // The file goes to the server in pieces, so its size isn't bound by the request limit.
  const preview = useMutation({
    ...sendNow,
    mutationFn: async (args: { content: CampaignExport; checkImages: boolean }) => {
      const images = args.checkImages ? [...args.content.images] : [];
      let checked = 0;
      const checkNext = async () => {
        for (let image = images.shift(); image && !closed.current; image = images.shift()) {
          try {
            await checkImage.mutateAsync({ image });
          } catch (err) {
            images.length = 0;
            throw err;
          }
          setProgress(`Checking images: ${++checked} of ${args.content.images.length}`);
        }
      };
      await Promise.all(Array.from({ length: 4 }, checkNext));
      setProgress("Comparing with the campaigns here…");
      const previews: CampaignImportPreview[] = [];
      for (const campaigns of inBatches(args.content.campaigns, IMPORT_BATCH)) {
        if (closed.current) break;
        previews.push(...(await previewBatch.mutateAsync({ campaigns })));
      }
      return previews;
    },
    onSettled: () => setProgress(undefined),
  });

  const run = useMutation({
    ...sendNow,
    mutationFn: async (args: { content: CampaignExport; selected: CampaignImportPreview[] }) => {
      const outcomes: Array<{ key: string; result: CampaignImportResult | "failed" }> = [];
      const failures: string[] = [];
      // Every request stores its images before it looks at the campaign, also on a conflict.
      const stored = new Set<string>();
      for (const [i, { key, currentRevision }] of args.selected.entries()) {
        if (stop.current || closed.current) break;
        setProgress(`Importing ${i + 1} of ${args.selected.length}…`);
        const campaign = args.content.campaigns.find((c) => c.key === key)!;
        const images = imagesToSend(args.content, campaign, stored);
        try {
          const result = await importOne.mutateAsync({
            campaign,
            expectedRevision: currentRevision,
            images,
          });
          for (const image of images) stored.add(image.id);
          outcomes.push({ key, result });
        } catch (err) {
          outcomes.push({ key, result: "failed" });
          failures.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return { outcomes, failures };
    },
    onSettled: () => {
      setProgress(undefined);
      // Also after a stop or a failure, which may come after some campaigns were written.
      void queryClient.invalidateQueries(trpc.ext["signup-campaigns"].pathFilter());
    },
    onSuccess: ({ outcomes, failures }, { content, selected }) => {
      const resultOf = new Map(outcomes.map((o) => [o.key, o.result]));
      const imported = content.campaigns.filter((c) => resultOf.get(c.key) === "imported");
      const conflicts = outcomes.filter((o) => o.result === "conflict").map((o) => o.key);
      const notReached = selected.filter((r) => !resultOf.has(r.key)).map((r) => r.key);
      const open = [
        ...conflicts,
        ...outcomes.filter((o) => o.result === "failed").map((o) => o.key),
        ...notReached,
      ];
      if (imported.length) {
        const [only] = imported;
        toast.success(`Imported ${countCampaigns(imported.length)}`, {
          description: importedNames(imported, new Date()),
          duration: 8_000,
          // Only once the dialog closes: while it is open, its overlay is in front of the toast.
          ...(imported.length === 1 &&
            !open.length && {
              action: {
                label: "Open",
                onClick: () => router.push(`/tools/signup-campaigns/${only.key}`),
              },
            }),
        });
      }
      if (!open.length) {
        props.onClose();
        return;
      }
      setNotice(
        [
          conflicts.length &&
            `Not imported, because someone changed ${conflicts.length === 1 ? "it" : "them"} meanwhile: ${conflicts.join(", ")}.`,
          failures.length &&
            // The request may have failed after the write, so the comparison tells what happened.
            `Not confirmed: ${failures.slice(0, 3).join("; ")}${failures.length > 3 ? ` and ${failures.length - 3} more` : ""}.`,
          notReached.length && `Stopped before ${countCampaigns(notReached.length)}.`,
          "Check the new comparison and import again.",
        ]
          .filter(Boolean)
          .join(" "),
      );
      // Only these stay selected: the new comparison may show changes in others nobody chose.
      setSkipped(new Set(content.campaigns.map((c) => c.key).filter((k) => !open.includes(k))));
      preview.mutate({ content, checkImages: false });
    },
  });

  const busy = preview.isPending || run.isPending;
  const onFile = async (picked: File | undefined) => {
    if (!picked || busy) return;
    setFile(undefined);
    setSkipped(new Set());
    setNotice(undefined);
    setFileError(undefined);
    preview.reset();
    run.reset();
    if (picked.size > CAMPAIGN_IMPORT_MAX_FILE_BYTES) {
      setFileError(`The file is larger than ${MAX_MB} MB`);
      return;
    }
    let text: string;
    try {
      text = await picked.text();
    } catch {
      setFileError("The file could not be read");
      return;
    }
    const parsed = parseCampaignExport(text);
    if (parsed.error !== undefined) {
      setFileError(parsed.error);
      return;
    }
    if (!parsed.file.campaigns.length) {
      setFileError("The file has no campaigns");
      return;
    }
    setFile({ name: picked.name, content: parsed.file });
    preview.mutate({ content: parsed.file, checkImages: true });
  };

  // What needs a look first.
  const rows = ORDER.flatMap((result) =>
    ((file && preview.data) ?? []).filter((r) => r.result === result),
  );
  const selected = rows.filter((r) => r.result !== "unchanged" && !skipped.has(r.key));
  const inFile = new Map(file?.content.campaigns.map((c) => [c.key, c]));
  const goLive = selected.filter((r) => stateAfterImport(inFile.get(r.key)!, now) === "active");
  const count = (result: CampaignImportPreview["result"]) =>
    rows.filter((r) => r.result === result).length;
  const fileImages = new Map(file?.content.images.map((img) => [img.id, img]));
  const imageSrc = (id: string) => {
    const image = fileImages.get(id);
    return image ? `data:${image.mimeType};base64,${image.dataBase64}` : campaignImageSrc(id);
  };
  const error = fileError ?? preview.error?.message ?? run.error?.message;

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && props.onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import campaigns</DialogTitle>
          <DialogDescription>
            From a file made with Export campaigns. You see what would change before anything is
            saved.
          </DialogDescription>
        </DialogHeader>

        {/* As tall as the campaigns need, up to most of the screen; the drop zone has a fixed height. */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md border",
            rows.length ? "max-h-[min(40rem,65vh)]" : "h-56",
          )}
        >
          {rows.length ? (
            <>
              <div className="border-b bg-slate-50 px-4 py-2.5 text-sm">
                <p className="truncate font-medium">{file!.name}</p>
                <p className="text-xs text-muted-foreground">
                  {count("new")} new, {count("changed")} changed, {count("unchanged")} unchanged
                  {count("unchanged") === rows.length && ". Nothing to import"}
                  {goLive.length > 0 &&
                    `. ${countCampaigns(goLive.length)} will be live after the import`}
                </p>
              </div>
              <ul className={cn("min-h-0 grow divide-y overflow-y-auto", busy && "opacity-60")}>
                {rows.map((r) => {
                  const campaign = inFile.get(r.key)!;
                  const unchanged = r.result === "unchanged";
                  return (
                    <li key={r.key}>
                      {/* Stays at the top while its differences scroll past, so they keep their name. */}
                      <label
                        className={cn(
                          "sticky top-0 z-10 flex items-center gap-3 bg-white px-4 py-3",
                          r.differences.length > 0 && "border-b border-slate-100",
                          unchanged ? "cursor-default" : "cursor-pointer",
                        )}
                      >
                        <Checkbox
                          checked={!unchanged && !skipped.has(r.key)}
                          disabled={unchanged || busy}
                          onCheckedChange={(on) => {
                            const next = new Set(skipped);
                            if (on === true) next.delete(r.key);
                            else next.add(r.key);
                            setSkipped(next);
                          }}
                        />
                        <span className={cn("min-w-0 grow", unchanged && "opacity-70")}>
                          <span className="block truncate text-sm font-medium">
                            {campaign.label}
                          </span>
                          <span className="block truncate font-mono text-xs text-muted-foreground">
                            {r.key}
                          </span>
                        </span>
                        <span className={cn("text-xs font-medium", results[r.result].className)}>
                          {results[r.result].label}
                        </span>
                        <span className="flex w-24 shrink-0 justify-end">
                          <StateBadge state={stateAfterImport(campaign, now)} />
                        </span>
                      </label>
                      {r.differences.length > 0 && (
                        <div className="ms-11 me-4 py-3">
                          <CampaignDifferences differences={r.differences} imageSrc={imageSrc} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void onFile(e.dataTransfer.files[0]);
              }}
              className={cn(
                "flex size-full flex-col items-center justify-center gap-2 px-6 text-center text-sm hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                dragging && "bg-primary/5",
              )}
            >
              {busy ? (
                <span className="flex items-center gap-2">
                  <Spinner /> {progress ?? "Checking the file…"}
                </span>
              ) : (
                <>
                  <FileJsonIcon className="size-6 text-muted-foreground" />
                  <span>
                    <span className="font-medium">Drop an export file</span> or{" "}
                    <span className="font-medium text-primary">browse</span>
                  </span>
                  <span className="text-xs text-muted-foreground">JSON, up to {MAX_MB} MB</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Stays when refreshing the comparison fails, so the import's report isn't lost. */}
        {notice && (
          <p
            role="status"
            className="max-h-24 shrink-0 overflow-y-auto rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium break-words text-destructive">
            {error}
            {preview.error && file && (
              <Button
                type="button"
                variant="link"
                className="ms-1 h-auto p-0 align-baseline"
                onClick={() =>
                  // After an import its images were checked already; the selection stays.
                  preview.mutate({ content: file.content, checkImages: !run.isSuccess })
                }
              >
                Try again
              </Button>
            )}
          </p>
        )}
        <DialogFooter className="gap-2">
          {rows.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="sm:me-auto"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Choose another file
            </Button>
          )}
          {run.isPending ? (
            // Stops between two campaigns; the ones already imported stay.
            <Button
              type="button"
              variant="outline"
              disabled={stopping}
              onClick={() => {
                stop.current = true;
                setStopping(true);
              }}
            >
              {stopping ? "Stopping…" : "Stop"}
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={props.onClose}>
              Cancel
            </Button>
          )}
          <LoadingButton
            isLoading={run.isPending}
            disabled={!selected.length || busy}
            onClick={() => {
              setNotice(undefined);
              stop.current = false;
              setStopping(false);
              run.mutate({ content: file!.content, selected });
            }}
          >
            {run.isPending && progress
              ? progress
              : selected.length
                ? `Import ${countCampaigns(selected.length)}`
                : "Import"}
          </LoadingButton>
        </DialogFooter>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Export file"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            // The same file again counts as a new choice.
            e.target.value = "";
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
