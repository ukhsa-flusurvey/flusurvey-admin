"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileJsonIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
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
import {
  CAMPAIGN_EXPORT_MAX_BYTES,
  importedFields,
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

const MAX_MB = CAMPAIGN_EXPORT_MAX_BYTES / 1024 / 1024;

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
  const preview = useMutation(trpc.ext["signup-campaigns"].previewImport.mutationOptions());
  const run = useMutation(
    trpc.ext["signup-campaigns"].import.mutationOptions({
      // Also after an error, which may come after some campaigns were already written.
      onSettled: () => queryClient.invalidateQueries(trpc.ext["signup-campaigns"].pathFilter()),
      onSuccess: (done, variables) => {
        const importedKeys = new Set(done.filter((r) => r.result === "imported").map((r) => r.key));
        const imported = variables.file.campaigns.filter((c) => importedKeys.has(c.key));
        const conflicts = done.filter((r) => r.result === "conflict").map((r) => r.key);
        if (imported.length) {
          const [only] = imported;
          toast.success(`Imported ${countCampaigns(imported.length)}`, {
            description: importedNames(imported, new Date()),
            duration: 8_000,
            ...(imported.length === 1 && {
              action: {
                label: "Open",
                onClick: () => router.push(`/tools/signup-campaigns/${only.key}`),
              },
            }),
          });
        }
        if (!conflicts.length) {
          props.onClose();
          return;
        }
        setNotice(
          `Not imported, because someone changed ${conflicts.length === 1 ? "it" : "them"} meanwhile: ${conflicts.join(", ")}. Check the new comparison and import again.`,
        );
        // Only these stay selected: the new comparison may show changes in others nobody chose.
        setSkipped(
          new Set(variables.file.campaigns.map((c) => c.key).filter((k) => !conflicts.includes(k))),
        );
        preview.mutate({ file: variables.file });
      },
    }),
  );

  const busy = preview.isPending || run.isPending;
  const onFile = async (picked: File | undefined) => {
    if (!picked || busy) return;
    setFile(undefined);
    setSkipped(new Set());
    setNotice(undefined);
    setFileError(undefined);
    preview.reset();
    run.reset();
    if (picked.size > CAMPAIGN_EXPORT_MAX_BYTES) {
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
    preview.mutate({ file: parsed.file });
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
      <DialogContent className="sm:max-w-2xl">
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
            "flex min-w-0 flex-col overflow-hidden rounded-md border",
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
                  <Spinner /> Checking the file…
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

        {notice && !error && (
          <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium break-words text-destructive">
            {error}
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
          <Button type="button" variant="outline" disabled={run.isPending} onClick={props.onClose}>
            Cancel
          </Button>
          <LoadingButton
            isLoading={run.isPending}
            disabled={!selected.length || busy}
            onClick={() => {
              setNotice(undefined);
              run.mutate({
                file: file!.content,
                selected: selected.map((r) => ({
                  key: r.key,
                  expectedRevision: r.currentRevision,
                })),
              });
            }}
          >
            {selected.length ? `Import ${countCampaigns(selected.length)}` : "Import"}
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
