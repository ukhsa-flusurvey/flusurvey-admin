"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Copies a signup link and says whether it worked. */
export async function copyLink(link: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Signup link copied");
    return true;
  } catch {
    toast.error("Couldn't copy the link");
    return false;
  }
}

/** A button that copies a signup link: an icon only, or with the word "Copy" (`labelled`). */
export default function CopyLinkButton(props: { link: string; labelled?: boolean }) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? CheckIcon : CopyIcon;
  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (await copyLink(props.link)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };
  if (props.labelled) {
    return (
      <Button variant="outline" size="sm" className="h-8 shrink-0 bg-white" onClick={onClick}>
        <Icon className="size-4 sm:me-1.5" />
        <span className="sr-only sm:not-sr-only">Copy</span>
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label="Copy signup link"
          onClick={onClick}
        >
          <Icon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Copy signup link</TooltipContent>
    </Tooltip>
  );
}
