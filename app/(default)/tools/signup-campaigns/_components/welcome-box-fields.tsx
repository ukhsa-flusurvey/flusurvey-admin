"use client";

import {
  CircleHelpIcon,
  FrameIcon,
  ImageIcon,
  MonitorIcon,
  PlusIcon,
  SmartphoneIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  CampaignWelcomeBox,
  type WelcomeBoxContent,
} from "@/components/signup-campaigns/welcome-box";
import {
  emptyWelcomeBox,
  WEBAPP_LOCALES,
  type campaignDetailsFormSchema,
  type CampaignDetailsFormValues,
  type WelcomeBoxFormValues,
} from "@/lib/signup-campaigns/form";
import { cn } from "@/lib/utils";
import ImageUpload, { campaignImageSrc } from "./image-upload";
import MarkdownEditor from "./markdown-editor";

type DetailsForm = UseFormReturn<
  CampaignDetailsFormValues,
  unknown,
  z.output<typeof campaignDetailsFormSchema>
>;

const CHEAT_SHEET: Array<[string, string]> = [
  ["## Heading", "heading"],
  ["### Heading", "smaller heading"],
  ["**bold**", "bold"],
  ["*italic*", "italic"],
  ["[text](https://…)", "link (https only)"],
  ["- item", "list"],
  ["1. item", "numbered list"],
  ["> text", "quote"],
  ["empty line", "new paragraph"],
];

/** The Markdown the box understands, behind a small button in the editor's bar. */
function FormattingHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
        >
          <CircleHelpIcon className="size-3.5" /> Formatting
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 text-xs">
        <p className="mb-2 font-medium">Formatting</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {CHEAT_SHEET.map(([code, meaning]) => (
            <div key={code} className="contents">
              <dt className="whitespace-nowrap font-mono text-slate-700">{code}</dt>
              <dd className="text-muted-foreground">{meaning}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

/** The box at one width, on the signup page's white column. */
function PreviewFrame(props: {
  label: string;
  icon: ReactNode;
  width: number;
  content: WelcomeBoxContent;
  imageSrc?: string;
}) {
  return (
    <figure className="shrink-0 space-y-1.5">
      <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {props.icon} {props.label}
      </figcaption>
      <div
        className="rounded-md bg-white p-4 ring-1 ring-slate-200 [&>div]:mb-0"
        style={{ width: props.width }}
      >
        <CampaignWelcomeBox content={props.content} imageSrc={props.imageSrc} />
      </div>
    </figure>
  );
}

/** The box as the signup page shows it, at phone and desktop width side by side. */
function Preview(props: { box: WelcomeBoxFormValues }) {
  const { box } = props;
  const content: WelcomeBoxContent = {
    lang: box.lang,
    bodyMarkdown: box.bodyMarkdown.trim() ? box.bodyMarkdown : "*Your message*",
    imageId: box.imageId || undefined,
    imageAlt: box.imageAlt,
    imageFit: box.imageFit,
  };
  const imageSrc = box.imageId ? campaignImageSrc(box.imageId) : undefined;
  return (
    <div className="h-full space-y-3 overflow-auto bg-slate-50 p-5">
      {/* Phone (a 375 px screen) and desktop (the 600 px box); stacked when the card is narrower. */}
      <div className="flex flex-wrap items-start justify-[safe_center] gap-6">
        <PreviewFrame
          label="Phone"
          icon={<SmartphoneIcon className="size-3.5" />}
          width={375}
          content={content}
          imageSrc={imageSrc}
        />
        <PreviewFrame
          label="Desktop"
          icon={<MonitorIcon className="size-3.5" />}
          width={632}
          content={content}
          imageSrc={imageSrc}
        />
      </div>
      {box.imageId && !box.imageAlt.trim() && (
        <p className="text-center text-xs text-muted-foreground">
          The image shows once it has alt text, as on the signup page.
        </p>
      )}
    </div>
  );
}

type BoxProps = { form: DetailsForm; code: string; disabled?: boolean };

/**
 * One locale's box as one panel with two tabs. Edit: the message on the left and the image with
 * its fit and alt text in a sidebar, with Formatting and Language in the panel's bar. Preview: the
 * box at phone and desktop width. Both stay mounted, so the editor keeps its undo history. From md
 * the panel has a fixed height and each tab scrolls; narrower, it's as tall as the taller tab.
 */
function BoxFields({ form, code, disabled }: BoxProps) {
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const box = form.watch(`boxes.${code}`);
  const boxErrors = form.formState.errors.boxes?.[code];
  const { submitCount } = form.formState;
  // A save that fails on this box shows the fields with the errors.
  useEffect(() => {
    if (submitCount && boxErrors) setTab("edit");
  }, [submitCount, boxErrors]);
  if (!box) return null;
  const hasImage = Boolean(box.imageId);
  const name = <K extends keyof WelcomeBoxFormValues>(field: K) =>
    `boxes.${code}.${field}` as const;
  const errorId = (field: "bodyMarkdown" | "lang") => `welcome-box-${code}-${field}-error`;

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as typeof tab)}
      className="overflow-hidden rounded-lg border"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b bg-slate-50/70 px-2 py-1">
        <TabsList className="h-8 bg-transparent p-0">
          <TabsTrigger value="edit" className="h-8 px-3">
            Edit
          </TabsTrigger>
          <TabsTrigger value="preview" className="h-8 px-3">
            Preview
          </TabsTrigger>
        </TabsList>
        {/* Both tools share one grid cell, the other one invisible, so the bar keeps its height
            when it wraps. */}
        <div className="grid justify-items-end">
          <div
            className={cn(
              "col-start-1 row-start-1 flex items-center gap-2",
              tab !== "edit" && "invisible",
            )}
          >
            <FormattingHelp />
            <span className="h-4 w-px bg-slate-200" aria-hidden />
            <FormField
              control={form.control}
              name={name("lang")}
              render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormLabel className="text-xs font-normal text-muted-foreground">
                    Language
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      disabled={disabled}
                      className="h-7 w-16 px-2 font-mono text-xs"
                      title="The language the message is written in, such as en or zh-HK"
                      aria-describedby={boxErrors?.lang ? errorId("lang") : undefined}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
          <p
            className={cn(
              "col-start-1 row-start-1 self-center px-2 text-xs text-muted-foreground",
              tab !== "preview" && "invisible",
            )}
          >
            As on the signup page, at phone and desktop width
          </p>
        </div>
      </div>

      {/* Both tabs share one grid cell, the inactive one invisible. From md the panel has a fixed
          height and each tab scrolls inside it; narrower, it's as tall as the taller tab. */}
      <div className="grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] md:h-[23rem]">
        <TabsContent
          value="edit"
          forceMount
          className="col-start-1 row-start-1 mt-0 min-h-0 min-w-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=inactive]:invisible"
        >
          <div className="grid h-full md:grid-cols-[minmax(0,1fr)_260px] md:grid-rows-[minmax(0,1fr)]">
            <FormField
              control={form.control}
              name={name("bodyMarkdown")}
              render={({ field, fieldState }) => (
                <FormItem className="h-72 min-h-0 space-y-0 md:h-full">
                  <FormLabel className="sr-only">Message</FormLabel>
                  <FormControl>
                    <MarkdownEditor
                      label="Welcome box message, in Markdown"
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={disabled}
                      invalid={!!fieldState.error}
                      placeholder="Thanks for signing up at our stand… (start a line with ## for a heading)"
                      bare
                      aria-describedby={fieldState.error ? errorId("bodyMarkdown") : undefined}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <div className="space-y-3 border-t bg-slate-50/40 p-4 md:overflow-y-auto md:border-t-0 md:border-l">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">Image</p>
                <p className="text-xs text-muted-foreground">optional</p>
              </div>
              <FormField
                control={form.control}
                name={name("imageId")}
                render={({ field }) => (
                  <ImageUpload
                    imageId={field.value}
                    fit={box.imageFit}
                    disabled={disabled}
                    onChange={(id) => {
                      const changed = id !== field.value;
                      field.onChange(id);
                      // A different image needs its own description; validated against the new ID.
                      // Without an image, the fit goes back to its default (it isn't stored then).
                      const options = {
                        shouldDirty: true,
                        shouldValidate: form.formState.isSubmitted,
                      };
                      if (changed) form.setValue(name("imageAlt"), "", options);
                      if (!id) form.setValue(name("imageFit"), "cover", options);
                    }}
                  />
                )}
              />
              {/* Always there, so uploading an image moves nothing; usable once there is one. */}
              <FormField
                control={form.control}
                name={name("imageFit")}
                render={({ field }) => (
                  <FormItem className="space-y-0">
                    <FormLabel className="sr-only">Show the image</FormLabel>
                    <FormControl>
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={field.value}
                        onValueChange={(v) => v && field.onChange(v)}
                        disabled={disabled || !hasImage}
                        className="grid grid-cols-2 bg-white"
                      >
                        <ToggleGroupItem
                          value="cover"
                          className="gap-1.5 text-xs"
                          title="Fill the space, for photos (the edges may be cropped)"
                        >
                          <ImageIcon className="size-3.5" /> Fill
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="contain"
                          className="gap-1.5 text-xs"
                          title="Show the whole image, for logos"
                        >
                          <FrameIcon className="size-3.5" /> Whole
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name={name("imageAlt")}
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="sr-only">Alt text</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        disabled={disabled || !hasImage}
                        className="bg-white text-sm"
                        placeholder={hasImage ? "Alt text" : "Upload an image first"}
                      />
                    </FormControl>
                    <FormDescription className="text-xs">
                      Alt text: what the image shows, for screen readers.
                    </FormDescription>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            </div>
          </div>
        </TabsContent>
        <TabsContent
          value="preview"
          forceMount
          className="col-start-1 row-start-1 mt-0 min-h-0 min-w-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=inactive]:invisible"
        >
          <Preview box={box} />
        </TabsContent>
      </div>

      {/* The message's and language's errors, under the panel's two halves. */}
      <MessageErrors form={form} code={code} errorId={errorId} />
    </Tabs>
  );
}

/**
 * Errors of the fields without room for a message of their own in the panel; each field points at
 * its message with aria-describedby.
 */
function MessageErrors(props: {
  form: DetailsForm;
  code: string;
  errorId: (field: "bodyMarkdown" | "lang") => string;
}) {
  const errors = props.form.formState.errors.boxes?.[props.code];
  const shown = (["bodyMarkdown", "lang"] as const).filter((f) => errors?.[f]?.message);
  if (!shown.length) return null;
  return (
    <div
      role="alert"
      className="space-y-0.5 border-t px-4 py-2 text-sm font-medium text-destructive"
    >
      {shown.map((f) => (
        <p key={f} id={props.errorId(f)}>
          {errors?.[f]?.message}
        </p>
      ))}
    </div>
  );
}

/** The welcome boxes of the details form, one per webapp locale. */
export default function WelcomeBoxFields(props: { form: DetailsForm; disabled?: boolean }) {
  const { form, disabled } = props;
  const boxes = form.watch("boxes");
  const several = WEBAPP_LOCALES.length > 1;
  const setBox = (code: string, box: WelcomeBoxFormValues | null) =>
    form.setValue(`boxes.${code}`, box, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });

  return (
    <section className="space-y-5 rounded-xl border bg-white px-5 pt-5 pb-6 shadow-sm sm:px-6">
      {WEBAPP_LOCALES.map(({ code, name }) => (
        <div key={code} className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">Welcome box{several ? ` · ${name}` : ""}</h3>
              <p className="text-sm text-muted-foreground">
                Shown above the signup form to people who come through the campaign&apos;s link.
              </p>
            </div>
            {boxes[code] && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={disabled}
                onClick={() => setBox(code, null)}
              >
                <Trash2Icon className="size-4 me-1.5" /> Remove box
              </Button>
            )}
          </div>
          {boxes[code] ? (
            <BoxFields form={form} code={code} disabled={disabled} />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">
                No welcome box: the link only marks the people who sign up through it.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => setBox(code, emptyWelcomeBox(code))}
              >
                <PlusIcon className="size-4 me-1.5" /> Add a welcome box
              </Button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
