import { ArrowRightIcon } from "lucide-react";
import { diffLines, type CampaignDifference } from "@/lib/signup-campaigns/transfer";
import { cn } from "@/lib/utils";

function Value(props: { children?: string; className: string }) {
  return props.children ? (
    <span className={cn("rounded px-1 py-0.5 break-words", props.className)}>{props.children}</span>
  ) : (
    <span className="text-muted-foreground">None</span>
  );
}

function TextDifference(props: { before?: string; after?: string }) {
  return (
    <div className="overflow-hidden rounded-md border text-xs leading-5">
      {diffLines(props.before ?? "", props.after ?? "").map((line, i) => (
        <div
          key={i}
          className={cn(
            "flex gap-2 px-2",
            line.type === "removed" && "bg-red-50 text-red-900",
            line.type === "added" && "bg-emerald-50 text-emerald-900",
            line.type === "same" && "text-muted-foreground",
          )}
        >
          <span className="w-2 shrink-0 select-none" aria-hidden>
            {line.type === "removed" ? "−" : line.type === "added" ? "+" : ""}
          </span>
          {line.type !== "same" && (
            <span className="sr-only">{line.type === "removed" ? "Removed:" : "Added:"}</span>
          )}
          <span className="min-w-0 break-words whitespace-pre-wrap">{line.text || " "}</span>
        </div>
      ))}
    </div>
  );
}

function ImageSide(props: { src?: string; alt: string }) {
  if (!props.src) return <span className="text-muted-foreground">None</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- stored image by ID, size unknown
    <img
      src={props.src}
      alt={props.alt}
      className="h-16 w-28 rounded border bg-white object-contain"
    />
  );
}

/**
 * What differs between two states of a campaign, field by field: short values side by side, texts
 * line by line, images as thumbnails. `imageSrc` gives an image ID's URL.
 */
export default function CampaignDifferences(props: {
  differences: CampaignDifference[];
  imageSrc: (id: string) => string;
}) {
  return (
    <dl className="space-y-3 text-sm">
      {props.differences.map(({ field, kind, before, after }) => (
        <div key={field} className="space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">{field}</dt>
          <dd>
            {kind === "text" ? (
              <TextDifference before={before} after={after} />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {kind === "image" ? (
                  <ImageSide src={before && props.imageSrc(before)} alt="Before" />
                ) : (
                  <Value className="bg-red-50 text-red-900">{before}</Value>
                )}
                <ArrowRightIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-label="becomes"
                />
                {kind === "image" ? (
                  <ImageSide src={after && props.imageSrc(after)} alt="After" />
                ) : (
                  <Value className="bg-emerald-50 text-emerald-900">{after}</Value>
                )}
              </div>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
