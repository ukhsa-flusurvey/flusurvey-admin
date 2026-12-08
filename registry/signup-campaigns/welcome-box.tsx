import Markdown, { type Components } from "react-markdown";

// Renders on the server (webapp signup page) and in the browser (admin preview), so no hooks and
// no framework-specific components. Installed under components/ so Tailwind sees its classes;
// it imports nothing from lib/signup-campaigns, and its content type matches CampaignLocaleContent.

/** One locale's welcome box; the same shape as `CampaignLocaleContent` in schemas.ts. */
export interface WelcomeBoxContent {
  lang: string;
  headline: string;
  bodyMarkdown: string;
  imageId?: string;
  imageAlt?: string;
}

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

// The box headline is an h2 under the page's h1, so Markdown headings become h3 (# and ##) or h4.
const components: Components = {
  h1: ({ children }) => <h3 className="font-semibold text-base">{children}</h3>,
  h2: ({ children }) => <h3 className="font-semibold text-base">{children}</h3>,
  h3: ({ children }) => <h4 className="font-semibold">{children}</h4>,
  h4: ({ children }) => <h4 className="font-semibold">{children}</h4>,
  h5: ({ children }) => <h4 className="font-semibold">{children}</h4>,
  h6: ({ children }) => <h4 className="font-semibold">{children}</h4>,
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

export function CampaignWelcomeBox({ content, imageSrc }: CampaignWelcomeBoxProps) {
  const imageAlt = content.imageAlt?.trim();
  const showImage = Boolean(content.imageId && imageSrc && imageAlt);
  return (
    <section
      lang={content.lang}
      className="border border-primary text-secondary-foreground p-4 rounded-md flex flex-col md:flex-row items-start justify-between mb-6 max-w-[600px] w-full mx-auto gap-4"
    >
      <div className="grow min-w-0 break-words">
        <h2 className="font-bold text-lg">{content.headline}</h2>
        {content.bodyMarkdown.trim() && (
          <div className="mt-2 text-sm flex flex-col gap-2">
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
        )}
      </div>
      {showImage && (
        // eslint-disable-next-line @next/next/no-img-element -- shared with apps that may not use next/image
        <img src={imageSrc} alt={imageAlt} className="max-w-[220px] h-auto shrink-0" />
      )}
    </section>
  );
}
