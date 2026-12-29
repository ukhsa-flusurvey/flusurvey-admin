import type { ReactNode } from "react";
import { CAMPAIGN_TIME_ZONE_LABEL, formatCampaignTime } from "@/lib/signup-campaigns/display";
import type { Campaign } from "@/lib/signup-campaigns/schemas";
import { cn } from "@/lib/utils";

function Row(props: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-3 text-sm">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="min-w-0 break-words text-right">{props.children}</dd>
    </div>
  );
}

const time = (d: Date | undefined) => d && `${formatCampaignTime(d)} ${CAMPAIGN_TIME_ZONE_LABEL}`;

/** A campaign's name, dates and notes, read-only; with `status`, whether it was active too. */
export default function CampaignRows(props: {
  campaign: Campaign;
  status?: boolean;
  className?: string;
}) {
  const c = props.campaign;
  return (
    <dl className={cn("divide-y", props.className)}>
      <Row label="Name">{c.label}</Row>
      {props.status && (
        <Row label="Status">
          {c.archivedAt ? "Archived" : c.status === "active" ? "Active" : "Draft"}
        </Row>
      )}
      <Row label="Starts">{time(c.validFrom) ?? "No start date"}</Row>
      <Row label="Ends">{time(c.validUntil) ?? "No end date"}</Row>
      <Row label="Notes">
        <span className="whitespace-pre-wrap">{c.internalNotes || "—"}</span>
      </Row>
    </dl>
  );
}
