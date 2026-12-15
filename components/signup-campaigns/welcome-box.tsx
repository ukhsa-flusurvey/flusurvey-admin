import type { CSSProperties } from "react";
import Markdown, { type Components } from "react-markdown";
import type { CampaignLocaleContent } from "@/lib/signup-campaigns/schemas";
import { cn } from "@/lib/utils";

// The admin preview of the box on the webapp's signup page. The webapp has its own copy of the box;
// keep the two in step (see lib/signup-campaigns/README.md). No hooks, so it renders on the server
// and in the browser. It lives under components/ so Tailwind sees its classes.

/** One locale's welcome box. */
export type WelcomeBoxContent = CampaignLocaleContent;

/** Markdown elements a welcome box may use. Anything else is unwrapped to its text. */
export const WELCOME_BOX_ALLOWED_ELEMENTS = [
  "p",
  "br",
  "strong",
  "em",
  "a",
  "ul",
  "ol",
  "li",
  "blockquote",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
];

/**
 * Only absolute https: links survive, in their canonical form (`https:example.org` would otherwise
 * resolve against the page); others render as plain text.
 */
export function safeWelcomeBoxUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

const heading = "font-bold text-lg";
const subheading = "font-semibold";

// Headings sit under the page's h1: # and ## (the message's heading) become h2, the rest h3.
const components: Components = {
  h1: ({ children }) => <h2 className={heading}>{children}</h2>,
  h2: ({ children }) => <h2 className={heading}>{children}</h2>,
  h3: ({ children }) => <h3 className={subheading}>{children}</h3>,
  h4: ({ children }) => <h3 className={subheading}>{children}</h3>,
  h5: ({ children }) => <h3 className={subheading}>{children}</h3>,
  h6: ({ children }) => <h3 className={subheading}>{children}</h3>,
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
  ol: ({ start, children }) => (
    <ol start={start} className="list-decimal pl-5 space-y-1">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 pl-3 italic">{children}</blockquote>
  ),
  // `href` already went through urlTransform, which empties anything but an https: link.
  a: ({ href, children }) => {
    if (!href) return <>{children}</>;
    return (
      <a href={href} className="underline" target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
};

export interface CampaignWelcomeBoxProps {
  content: WelcomeBoxContent;
  /** URL of `content.imageId`, such as `/api/campaign-images/<id>`; each app serves images its own way. */
  imageSrc?: string;
}

/** The webapp's primary colour (its `--primary`), which the box's border uses. */
const WEBAPP_PRIMARY = "342 77% 41%";

export function CampaignWelcomeBox({ content, imageSrc }: CampaignWelcomeBoxProps) {
  const imageAlt = content.imageAlt?.trim();
  const showImage = Boolean(content.imageId && imageSrc && imageAlt);
  const whole = content.imageFit === "contain";
  return (
    // The webapp switches layout at its md breakpoint (the window's width); this preview switches
    // at its container's, so the editor can show it at phone and desktop width.
    // Two items inside the padding: the message and the image. Narrow: the image first, centred,
    // then the message. From 600 px: the message on the left, centred vertically, the image right.
    <div className="@container mb-6" style={{ "--primary": WEBAPP_PRIMARY } as CSSProperties}>
      <section
        lang={content.lang}
        className="border border-primary bg-white text-secondary-foreground rounded-md p-4 flex flex-col gap-4 @[600px]:flex-row-reverse @[600px]:items-center max-w-[600px] w-full mx-auto"
      >
        {showImage && (
          <div
            className={cn(
              "relative shrink-0",
              whole
                ? "mx-auto w-[162px] h-[100px] @[600px]:w-[220px] @[600px]:h-[136px]"
                : // A photo fills its frame: the inner width on phones, at most 400 px and centred
                  // (so a wider narrow layout doesn't crop it to a strip), a column as tall as the text.
                  "mx-auto w-full max-w-[400px] h-[148px] @[600px]:mx-0 @[600px]:w-[220px] @[600px]:max-w-none @[600px]:h-auto @[600px]:min-h-[120px] @[600px]:self-stretch",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- the box only gets the image ID, and next/image needs its size */}
            <img
              src={imageSrc}
              alt={imageAlt}
              className={cn(
                "absolute inset-0 size-full rounded-[4px]",
                whole ? "object-contain" : "object-cover",
              )}
            />
          </div>
        )}
        <div className="grow min-w-0 break-words text-sm flex flex-col gap-2">
          {/* A headline stored before CAMP-16, shown as the message's heading. */}
          {content.headline && <h2 className={heading}>{content.headline}</h2>}
          <Markdown
            skipHtml
            allowedElements={WELCOME_BOX_ALLOWED_ELEMENTS}
            unwrapDisallowed
            urlTransform={(url) => safeWelcomeBoxUrl(url) ?? ""}
            components={components}
          >
            {content.bodyMarkdown}
          </Markdown>
        </div>
      </section>
    </div>
  );
}
