"use client";

import { useMutation } from "@tanstack/react-query";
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
import type { CampaignState } from "@/lib/signup-campaigns/model";
import { CAMPAIGN_EXPORT_MAX_BYTES } from "@/lib/signup-campaigns/transfer";
import { useTRPC } from "@/lib/trpc/client";
import StateBadge from "./state-badge";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const countCampaigns = (n: number) => `${n} ${n === 1 ? "campaign" : "campaigns"}`;

/** Picks campaigns and downloads them as one file. Starts with `preselected`; mount it per opening. */
export default function ExportDialog(props: {
  campaigns: Array<{ key: string; label: string; state: CampaignState }>;
  preselected: string[];
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const [selected, setSelected] = useState(() => new Set(props.preselected));
  // The export's onSuccess also runs after the dialog is gone.
  const cancelled = useRef(false);
  const cancel = () => {
    cancelled.current = true;
    props.onClose();
  };
  const exportFile = useMutation({
    ...trpc.ext["signup-campaigns"].export.mutationOptions(),
    onSuccess: (file) => {
      if (cancelled.current) return;
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
      if (blob.size > CAMPAIGN_EXPORT_MAX_BYTES) {
        throw new Error(
          `The file would be larger than the ${CAMPAIGN_EXPORT_MAX_BYTES / 1024 / 1024} MB an import accepts. Export fewer campaigns at a time`,
        );
      }
      download(blob, `signup-campaigns-${file.exportedAt.slice(0, 10)}.json`);
      toast.success(`Exported ${countCampaigns(file.campaigns.length)}`);
      props.onClose();
    },
  });
  const all = props.campaigns.length > 0 && selected.size === props.campaigns.length;
  const toggle = (key: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(key);
    else next.delete(key);
    setSelected(next);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && cancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Export campaigns</DialogTitle>
          <DialogDescription>
            Downloads one file with the campaigns as they are now, images and notes included, to
            import in another environment. Their history stays here.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 overflow-hidden rounded-md border">
          <label className="flex cursor-pointer items-center gap-3 border-b bg-slate-50 px-3 py-2 text-sm font-medium">
            <Checkbox
              checked={all}
              disabled={exportFile.isPending}
              onCheckedChange={(on) =>
                setSelected(new Set(on === true ? props.campaigns.map((c) => c.key) : []))
              }
            />
            All campaigns
            <span className="ms-auto text-xs font-normal text-muted-foreground tabular-nums">
              {selected.size} of {props.campaigns.length} selected
            </span>
          </label>
          <ul className="max-h-[min(20rem,45vh)] divide-y overflow-y-auto">
            {props.campaigns.map((c) => (
              <li key={c.key}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                  <Checkbox
                    checked={selected.has(c.key)}
                    disabled={exportFile.isPending}
                    onCheckedChange={(on) => toggle(c.key, on === true)}
                  />
                  <span className="min-w-0 grow">
                    <span className="block truncate text-sm">{c.label}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {c.key}
                    </span>
                  </span>
                  <StateBadge state={c.state} />
                </label>
              </li>
            ))}
          </ul>
        </div>
        {exportFile.error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {exportFile.error.message}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
          <LoadingButton
            isLoading={exportFile.isPending}
            disabled={!selected.size}
            onClick={() => exportFile.mutate({ keys: [...selected] })}
          >
            Export {countCampaigns(selected.size)}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
