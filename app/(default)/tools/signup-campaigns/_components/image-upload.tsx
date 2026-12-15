"use client";

import { useMutation } from "@tanstack/react-query";
import { ImageIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES,
  CAMPAIGN_IMAGE_MIN_DIMENSION,
  CAMPAIGN_IMAGE_TYPES,
} from "@/lib/signup-campaigns/schemas";
import { useTRPC } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";

/** The admin's URL for a stored welcome box image. */
export const campaignImageSrc = (id: string) => `/api/signup-campaigns/images/${id}`;

const ACCEPTED: readonly string[] = CAMPAIGN_IMAGE_TYPES;
const MAX_MB = CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES / 1024 / 1024;

/** The file's bytes as base64, without the data URL prefix. */
const readAsBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.readAsDataURL(file);
  });

function FrameButton(props: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-7 bg-white/90 shadow-sm"
          aria-label={props.label}
          disabled={props.disabled}
          onClick={props.onClick}
        >
          {props.children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{props.label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The welcome box image in a frame: a drop area to pick one, or the image as the box shows it
 * (filled or whole) with Replace and Remove. The server checks it again (type by its bytes, size,
 * dimensions) and re-encodes it; `onChange` gets the stored image's ID.
 */
export default function ImageUpload(props: {
  imageId: string;
  fit: "cover" | "contain";
  onChange: (imageId: string) => void;
  disabled?: boolean;
}) {
  const trpc = useTRPC();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // Reading the file counts as part of the upload (same mutation key), so the details form can
  // hold its Save and Discard until the image's ID is in.
  const options = trpc.ext["signup-campaigns"].uploadImage.mutationOptions();
  const upload = useMutation({
    mutationKey: options.mutationKey,
    mutationFn: async (file: File, context) =>
      options.mutationFn!({ dataBase64: await readAsBase64(file) }, context),
  });
  // A local check fails like the server would, without sending the file.
  const [localError, setLocalError] = useState<string>();
  const error = localError ?? upload.error?.message;

  const disabled = props.disabled || upload.isPending;
  const onFile = (file: File | undefined) => {
    if (!file || disabled) return;
    setLocalError(undefined);
    upload.reset();
    if (!ACCEPTED.includes(file.type)) {
      setLocalError(
        `${file.type === "image/svg+xml" ? "SVG images aren't supported. " : ""}Use a PNG, JPEG or WebP image`,
      );
      return;
    }
    if (file.size > CAMPAIGN_IMAGE_MAX_UPLOAD_BYTES) {
      setLocalError(`The file is larger than ${MAX_MB} MB`);
      return;
    }
    upload.mutate(file, { onSuccess: (saved) => props.onChange(saved.id) });
  };
  const pick = () => input.current?.click();

  return (
    <div className="space-y-1.5">
      <div
        className={cn(
          "relative h-[140px] overflow-hidden rounded-md bg-white",
          props.imageId ? "border bg-slate-50" : "border-[1.5px] border-dashed",
          dragging && "border-primary bg-primary/5",
        )}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFile(e.dataTransfer.files[0]);
        }}
      >
        {props.imageId ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- stored image by ID, size unknown */}
            <img
              src={campaignImageSrc(props.imageId)}
              alt=""
              className={cn(
                "size-full",
                props.fit === "contain" ? "object-contain p-3" : "object-cover",
              )}
            />
            <div className="absolute top-2 right-2 flex gap-1">
              <FrameButton label="Replace image" disabled={disabled} onClick={pick}>
                <RefreshCwIcon className="size-3.5" />
              </FrameButton>
              <FrameButton
                label="Remove image"
                disabled={disabled}
                onClick={() => {
                  setLocalError(undefined);
                  upload.reset();
                  props.onChange("");
                }}
              >
                <Trash2Icon className="size-3.5" />
              </FrameButton>
            </div>
          </>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={pick}
            className="flex size-full flex-col items-center justify-center gap-1.5 px-3 text-center text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ImageIcon className="size-5 text-muted-foreground" />
            <span>
              <span className="font-medium">Drop an image</span> or{" "}
              <span className="font-medium text-primary">browse</span>
            </span>
            <span className="text-xs text-muted-foreground">
              PNG, JPEG or WebP, up to {MAX_MB} MB, at least {CAMPAIGN_IMAGE_MIN_DIMENSION} px
            </span>
          </button>
        )}
        {upload.isPending && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white/80 text-sm">
            <Spinner /> Uploading…
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          // The same file again counts as a new choice.
          e.target.value = "";
        }}
      />
    </div>
  );
}
