import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { welcomeBoxMessage } from "@/lib/signup-campaigns/form";
import { CampaignWelcomeBox, safeWelcomeBoxUrl } from "./welcome-box";

const render = (bodyMarkdown: string, extra: object = {}, imageSrc?: string) =>
  renderToStaticMarkup(
    <CampaignWelcomeBox content={{ lang: "zh-HK", bodyMarkdown, ...extra }} imageSrc={imageSrc} />,
  );

describe("CampaignWelcomeBox", () => {
  it("sets lang, and starts with the first paragraph when there is no heading", () => {
    const html = render("Hello");
    expect(html).toContain('lang="zh-HK"');
    expect(html).not.toContain("<h2");
    expect(html).toMatch(/gap-2"><p>Hello<\/p>/);
  });

  it("shows a headline stored before CAMP-16 as text in an h2", () => {
    const html = render("Hi", { headline: "Welcome <b>" });
    expect(html).toContain('<h2 class="font-bold text-lg">Welcome &lt;b&gt;</h2><p>Hi</p>');
  });

  it("drops raw HTML", () => {
    const html = render("Hi <script>alert(1)</script> <img src=x onerror=alert(1)> **there**");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("onerror");
    expect(html).toContain("<strong>there</strong>");
  });

  it("keeps https links and turns other links into text", () => {
    const html = render(
      "[ok](https://example.org/a) [js](javascript:alert(1)) [http](http://example.org) [rel](/path)",
    );
    expect(html).toContain(
      '<a href="https://example.org/a" class="underline" target="_blank" rel="noopener noreferrer">ok</a>',
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("http://example.org");
    expect(html).not.toContain('href="/path"');
    expect(html).toContain("js");
    expect(html).toContain("rel");
  });

  it("keeps a legacy headline's text once it is moved into the message", () => {
    const shown = (headline: string) =>
      render(welcomeBoxMessage({ headline, bodyMarkdown: "" })).match(/<h2[^>]*>(.*?)<\/h2>/)?.[1];
    expect(shown("Welcome #")).toBe("Welcome #");
    expect(shown("Tom & Jerry &copy;")).toBe("Tom &amp; Jerry &amp;copy;");
    expect(shown("#1 *fans* [here] <b>")).toBe("#1 *fans* [here] &lt;b&gt;");
  });

  it("maps headings to h2 and h3 only, under the page's h1", () => {
    const html = render("# One\n\n## Two\n\n### Three\n\n###### Six");
    expect(html).not.toMatch(/<h[1456]/);
    expect(html.match(/<h2 class="font-bold text-lg"/g)).toHaveLength(2);
    expect(html.match(/<h3/g)).toHaveLength(2);
  });

  it("unwraps elements outside the allowed set", () => {
    const html = render(
      "![alt](https://example.org/x.png)\n\n| a | b |\n|---|---|\n\n```\ncode\n```",
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<pre");
    expect(html).not.toContain("<code");
  });

  it("shows the image only with its source and alt text", () => {
    const imageId = "a".repeat(64);
    expect(render("", { imageId, imageAlt: "Logo" }, "/img/a")).toContain(
      '<img src="/img/a" alt="Logo"',
    );
    expect(render("", { imageId, imageAlt: "Logo" })).not.toContain("<img");
    expect(render("", { imageId, imageAlt: "   " }, "/img/a")).not.toContain("<img");
    expect(render("", { imageId, imageAlt: " Logo " }, "/img/a")).toContain('alt="Logo"');
  });

  it("fills the frame with a photo unless asked to show the image whole, without a fade", () => {
    const imageId = "a".repeat(64);
    const photo = render("", { imageId, imageAlt: "Photo" }, "/img/a");
    expect(photo).toContain("object-cover");
    expect(photo).not.toContain("mask-image");
    // At most 400 px wide in the narrow layout, so it isn't cropped to a strip.
    expect(photo).toContain("max-w-[400px]");
    const logo = render("", { imageId, imageAlt: "Logo", imageFit: "contain" }, "/img/a");
    expect(logo).toContain("object-contain");
    expect(logo).toContain("w-[162px] h-[100px]");
  });

  it("keeps the starting number of an ordered list", () => {
    expect(render("3. Three\n4. Four")).toContain('<ol start="3"');
  });
});

describe("safeWelcomeBoxUrl", () => {
  it("allows only absolute https URLs", () => {
    expect(safeWelcomeBoxUrl("https://x.org")).toBe("https://x.org/");
    expect(safeWelcomeBoxUrl("HTTPS://x.org")).toBe("https://x.org/");
    // Would otherwise resolve against the signup page as a relative path.
    expect(safeWelcomeBoxUrl("https:example.org")).toBe("https://example.org/");
    expect(safeWelcomeBoxUrl("mailto:a@b.c")).toBeUndefined();
    expect(safeWelcomeBoxUrl("//x.org")).toBeUndefined();
  });
});
