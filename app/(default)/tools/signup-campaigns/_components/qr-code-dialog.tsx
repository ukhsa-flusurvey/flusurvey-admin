"use client";

import { DownloadIcon } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { displayLink } from "@/lib/signup-campaigns/display";
import { download } from "./download";

// Black on white with the standard quiet zone of 4 modules, and medium error correction, which
// survives some print wear while keeping the code coarse enough to scan from a distance.
const QR_OPTIONS = {
  errorCorrectionLevel: "M",
  margin: 4,
  color: { dark: "#000000", light: "#ffffff" },
} as const;

/** PNG width in pixels: about 10 cm at 300 dpi. */
const PNG_WIDTH = 1200;

/** The campaign's signup link as a QR code, to download as PNG or SVG. */
export default function QrCodeDialog(props: {
  campaignKey: string;
  link: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { campaignKey, link, open, onOpenChange } = props;
  const [svg, setSvg] = useState<string>();

  useEffect(() => {
    if (!open) return;
    let current = true;
    QRCode.toString(link, { ...QR_OPTIONS, type: "svg" }).then(
      (s) => current && setSvg(s),
      () => current && toast.error("Couldn't make the QR code"),
    );
    return () => {
      current = false;
    };
  }, [link, open]);

  const name = `signup-${campaignKey}-qr`;
  const downloadSvg = () => {
    if (svg) download(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);
  };
  const downloadPng = async () => {
    try {
      const canvas = document.createElement("canvas");
      await QRCode.toCanvas(canvas, link, { ...QR_OPTIONS, width: PNG_WIDTH });
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!png) throw new Error("No PNG");
      download(png, `${name}.png`);
    } catch {
      toast.error("Couldn't make the PNG");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>QR code</DialogTitle>
          <DialogDescription>
            Opens the campaign&apos;s signup link. Use the SVG for print; it stays sharp at any
            size.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          {/* Fixed size, so the dialog doesn't move once the code is made. */}
          <div className="size-56 rounded-lg border bg-white">
            {svg && (
              // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                alt={`QR code for ${displayLink(link)}`}
                className="size-full"
              />
            )}
          </div>
          <p className="max-w-full truncate font-mono text-xs text-muted-foreground">
            {displayLink(link)}
          </p>
        </div>
        <DialogFooter className="gap-2 sm:justify-center">
          <Button variant="outline" disabled={!svg} onClick={downloadPng}>
            <DownloadIcon className="size-4 me-1.5" /> PNG
          </Button>
          <Button disabled={!svg} onClick={downloadSvg}>
            <DownloadIcon className="size-4 me-1.5" /> SVG
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
