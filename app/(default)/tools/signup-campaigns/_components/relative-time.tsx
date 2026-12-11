"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  CAMPAIGN_TIME_ZONE_LABEL,
  formatCampaignTime,
  relativeTime,
} from "@/lib/signup-campaigns/display";

/** "in 7 weeks", with the exact UK time on hover. */
export default function RelativeTime(props: {
  date: Date;
  /** The clock to measure from, when the caller decides by it too (such as "Ends" or "Ended"). */
  now?: Date;
  prefix?: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <time dateTime={props.date.toISOString()} className={props.className}>
          {props.prefix}
          {relativeTime(props.date, props.now)}
        </time>
      </TooltipTrigger>
      <TooltipContent>
        {formatCampaignTime(props.date)} {CAMPAIGN_TIME_ZONE_LABEL}
      </TooltipContent>
    </Tooltip>
  );
}
