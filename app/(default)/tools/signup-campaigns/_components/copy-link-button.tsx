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

/** An icon button that copies a signup link. */
export default function CopyLinkButton(props: { link: string }) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? CheckIcon : CopyIcon;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label="Copy signup link"
          onClick={async (e) => {
            e.stopPropagation();
            if (await copyLink(props.link)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }
          }}
        >
          <Icon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Copy signup link</TooltipContent>
    </Tooltip>
  );
}
