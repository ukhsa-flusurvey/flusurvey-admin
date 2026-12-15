"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderExt } from "@codemirror/view";
import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Marks the transactions that take in a new `value`, which aren't edits to report back. */
const fromProps = Annotation.define<boolean>();

const theme = EditorView.theme({
  "&": { fontSize: "0.875rem" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.5" },
  ".cm-content": { padding: "0.5rem 0", minHeight: "var(--editor-min-height, 9rem)" },
  ".cm-line": { padding: "0 0.75rem" },
  ".cm-placeholder": { color: "hsl(var(--muted-foreground))" },
});

/**
 * A plain CodeMirror 6 editor for Markdown: highlighting, undo history, soft-wrapped lines.
 * Controlled: a `value` from outside (a form reset) replaces the text, keeping the history.
 */
export default function MarkdownEditor(props: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  /** Height of the empty editor; it grows with the text. */
  minHeight?: string;
  /** No border of its own, for an editor inside a panel. */
  bare?: boolean;
  /** Names the editor for screen readers (a <label> can't point at it). */
  label: string;
  /** From FormControl: the error message's ID joins the description while there is an error. */
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const settings = useRef(new Compartment());
  const describedBy = props["aria-describedby"];
  const settingsFor = () => [
    EditorView.editable.of(!props.disabled),
    EditorView.contentAttributes.of({
      ...(props.id ? { id: props.id } : {}),
      ...(describedBy ? { "aria-describedby": describedBy } : {}),
      "aria-label": props.label,
      "aria-multiline": "true",
      "aria-invalid": props.invalid ? "true" : "false",
    }),
  ];
  // The latest callbacks, so the editor (created once) always calls the current ones.
  const callbacks = useRef({ onChange: props.onChange, onBlur: props.onBlur });
  callbacks.current = { onChange: props.onChange, onBlur: props.onBlur };

  useEffect(() => {
    const v = new EditorView({
      parent: parent.current!,
      state: EditorState.create({
        doc: props.value,
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdown(),
          syntaxHighlighting(defaultHighlightStyle),
          EditorView.lineWrapping,
          placeholderExt(props.placeholder ?? ""),
          theme,
          settings.current.of(settingsFor()),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(fromProps))) {
              callbacks.current.onChange(u.state.doc.toString());
            }
          }),
          EditorView.domEventHandlers({ blur: () => callbacks.current.onBlur?.() }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // Created once; the value and settings are kept in step below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    // CodeMirror stores line breaks as \n, so a stored \r\n text is the same text.
    if (v && v.state.doc.toString() !== props.value.replace(/\r\n?/g, "\n")) {
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: props.value },
        annotations: fromProps.of(true),
      });
    }
  }, [props.value]);

  useEffect(() => {
    view.current?.dispatch({ effects: settings.current.reconfigure(settingsFor()) });
    // settingsFor reads exactly these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.disabled, props.id, props.invalid, props.label, describedBy]);

  return (
    <div
      ref={parent}
      // A bare editor fills its cell: its content does too, so a click below short text lands in it.
      style={
        props.bare || props.minHeight
          ? ({ "--editor-min-height": props.bare ? "100%" : props.minHeight } as CSSProperties)
          : undefined
      }
      className={cn(
        props.bare
          ? "h-full bg-background [&_.cm-editor]:h-full"
          : "rounded-md border border-input bg-background shadow-sm focus-within:ring-1 focus-within:ring-ring",
        props.invalid && !props.bare && "border-destructive",
        props.disabled && "cursor-not-allowed opacity-50",
      )}
    />
  );
}
