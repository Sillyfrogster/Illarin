"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, placeholder as empty, keymap } from "@codemirror/view";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "@/components/ui/toast";
import type { BrowseWork } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { useOrigins } from "@/lib/origins";
import { workAddresses } from "@/lib/post-works";
import { type FindPicture, pictureAt } from "../written-picture";
import {
  dropShape,
  insertBlock,
  nest,
  nextLine,
  shapesAt,
  toggleMark,
} from "./commands";
import { pastedText } from "./from-html";
import { looks, setCopies } from "./looks";
import { around, each, type Mark, treeOf } from "./syntax";
import { type Kit, type Lit, Toolbar } from "./Toolbar";
import type { Copies, PictureActs } from "./widgets";
import "./writer.css";

export type WriterPictures = {
  // both answer the picture's id
  add: (file: File) => Promise<string>;
  copy: (address: string) => Promise<string>;
  find: FindPicture;
};

type Props = {
  autoFocus?: boolean;
  className?: string;
  end?: ReactNode;
  kit: Kit;
  label: string;
  // busy while pictures are on their way, since leaving now would lose them
  onBusy?: (busy: boolean) => void;
  onDone?: () => void;
  onText: (text: string) => void;
  pictures?: WriterPictures;
  placeholder?: string;
  // where the caret starts, and how far down the window that place was
  start?: { at: number; y?: number };
  toolbar?: "above" | "over";
  // where the tools stand, when it isn’t above the text
  bar?: HTMLElement | null;
  value: string;
  // draws a line that holds only a work’s address as that work
  works?: (id: string) => Promise<BrowseWork | undefined>;
};

const MARKS: Mark[] = ["strong", "emphasis", "delete", "inlineCode", "link"];
const MARKDOWN = /\.(?:md|markdown|txt)$/i;
const FRONT_MATTER = /^---\n[\s\S]*?\n---\n+/;

const isRemote = (address: string) => /^https?:/i.test(address);
const bare = (address: string) => address.replace(/#(left|right)$/i, "");

const litAt = (state: EditorState): Lit => ({
  marks: MARKS.filter((one) => around(state, one)),
  shapes: [...shapesAt(state)],
});
const same = (one: Lit, other: Lit) =>
  one.marks.join() === other.marks.join() &&
  one.shapes.join() === other.shapes.join();

export function scrolls(box: HTMLElement): Element | null {
  for (let up = box.parentElement; up; up = up.parentElement)
    if (
      up.scrollHeight > up.clientHeight &&
      /auto|scroll/.test(getComputedStyle(up).overflowY)
    )
      return up;
  return document.scrollingElement;
}

// Writer never changes what was typed, and only draws it the way visitors read it
export function Writer({
  autoFocus,
  bar,
  className,
  end,
  kit,
  label,
  onBusy,
  onDone,
  onText,
  pictures,
  placeholder,
  start,
  toolbar = "above",
  value,
  works,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView>();
  const [lit, setLit] = useState<Lit>({ marks: [], shapes: [] });
  const [adding, setAdding] = useState(0);
  const [picked, setPicked] = useState<number>();
  const [over, setOver] = useState(false);
  const { site } = useOrigins();
  const written = useRef(value);
  const copies = useRef<Copies>({});
  const latest = useRef({ onDone, onText, pictures });
  latest.current = { onDone, onText, pictures };

  const copying = Object.values(copies.current).includes("copying");
  const busy = adding > 0 || copying;
  const tell = useRef(onBusy);
  tell.current = onBusy;
  useEffect(() => tell.current?.(busy), [busy]);

  const copy = useCallback(async (now: EditorView, address: string) => {
    const from = bare(address);
    const { pictures } = latest.current;
    if (!pictures || copies.current[from] === "copying") return;
    const say = (state?: Copies[string]) => {
      const { [from]: _, ...rest } = copies.current;
      copies.current = state ? { ...rest, [from]: state } : rest;
      now.dispatch({ effects: setCopies.of(copies.current) });
      setAdding((count) => count + (state === "copying" ? 1 : -1));
    };
    say("copying");
    try {
      const id = await pictures.copy(from);
      const changes: { from: number; insert: string; to: number }[] = [];
      const text = now.state.doc.toString();
      each(treeOf(now.state.doc), (node) => {
        if (node.type !== "image" || bare(node.url) !== from) return;
        const begin = node.position?.start.offset ?? 0;
        const at = text.indexOf(from, begin);
        if (at < 0 || at > (node.position?.end.offset ?? 0)) return;
        changes.push({ from: at, insert: `media:${id}`, to: at + from.length });
      });
      now.dispatch({
        annotations: Transaction.addToHistory.of(false),
        changes,
      });
      say();
    } catch {
      say("failed");
    }
  }, []);

  const copyAll = useCallback(
    (now: EditorView, text: string) => {
      if (!latest.current.pictures || !/!\[/.test(text)) return;
      const found = new Set<string>();
      each(treeOf(now.state.doc), (node) => {
        if (
          node.type === "image" &&
          isRemote(node.url) &&
          text.includes(node.url) &&
          !pictureAt(node.url, site)
        )
          found.add(bare(node.url));
      });
      for (const one of found) void copy(now, one);
    },
    [copy, site],
  );

  const take = useCallback(
    async (now: EditorView, files: File[], at?: number) => {
      const { pictures } = latest.current;
      const page = files.find((one) => MARKDOWN.test(one.name));
      if (page) {
        const text = (await page.text())
          .replace(/\r\n?/g, "\n")
          .replace(/^\uFEFF/, "")
          .replace(FRONT_MATTER, "")
          .trimEnd();
        const { doc, selection } = now.state;
        const blank = !doc.toString().trim();
        const spot = blank ? 0 : (at ?? selection.main.to);
        const insert = blank || !spot ? text : `\n\n${text}\n\n`;
        now.dispatch({
          changes: { from: spot, insert, to: blank ? doc.length : spot },
          selection: { anchor: spot },
          userEvent: "input.paste",
        });
        now.focus();
        copyAll(now, text);
        return true;
      }
      const images = files.filter((one) => one.type.startsWith("image/"));
      if (!images.length || !pictures) return false;
      if (at !== undefined) now.dispatch({ selection: { anchor: at } });
      setAdding((count) => count + 1);
      try {
        const lines: string[] = [];
        for (const file of images) {
          const id = await pictures.add(file);
          lines.push(`![](media:${id})`);
        }
        insertBlock(now, lines.join("\n"));
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "The picture wasn’t added. Try again.",
        );
      } finally {
        setAdding((count) => count - 1);
      }
      return true;
    },
    [copyAll],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: The editor is made once and keeps the text from then on.
  useLayoutEffect(() => {
    const parent = box.current;
    if (!parent) return;
    const read = new Map<string, Promise<BrowseWork | undefined>>();
    const acts: PictureActs = {
      works: works && {
        idsIn: (text) => workAddresses(text, site),
        read: (id) => {
          const found = read.get(id) ?? works(id).catch(() => undefined);
          read.set(id, found);
          return found;
        },
      },
      copy: pictures ? (address) => void copy(made, address) : undefined,
      find: (id) => latest.current.pictures?.find(id),
      idOf: (address) => pictureAt(address, site),
      open: setPicked,
    };
    const made: EditorView = new EditorView({
      parent,
      state: EditorState.create({
        doc: value,
        selection: { anchor: Math.min(start?.at ?? 0, value.length) },
        extensions: [
          history(),
          keymap.of([
            { key: "Mod-b", run: (now) => toggleMark(now, "strong") },
            { key: "Mod-i", run: (now) => toggleMark(now, "emphasis") },
            { key: "Enter", run: nextLine },
            { key: "Backspace", run: dropShape },
            { key: "Tab", run: nest(1), shift: nest(-1) },
            {
              key: "Escape",
              run: () => {
                latest.current.onDone?.();
                return Boolean(latest.current.onDone);
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.lineWrapping,
          EditorState.allowMultipleSelections.of(false),
          EditorView.contentAttributes.of({
            "aria-label": label,
            autocapitalize: "sentences",
            autocorrect: "on",
            spellcheck: "true",
          }),
          placeholder ? empty(placeholder) : [],
          looks(acts),
          EditorView.domEventHandlers({
            paste: (event, now) => {
              const data = event.clipboardData;
              if (!data) return false;
              const plain = data.getData("text/plain");
              if (!plain && data.files.length) {
                void take(now, [...data.files]);
                return true;
              }
              const text = pastedText(plain, data.getData("text/html"));
              if (text !== null)
                now.dispatch(now.state.replaceSelection(text), {
                  scrollIntoView: true,
                  userEvent: "input.paste",
                });
              setTimeout(() => copyAll(now, text ?? plain));
              return text !== null;
            },
            dragover: (event) => {
              if (event.dataTransfer?.types.includes("Files")) setOver(true);
              return false;
            },
            dragleave: () => setOver(false),
            drop: (event, now) => {
              setOver(false);
              const files = [...(event.dataTransfer?.files ?? [])];
              if (!files.length) return false;
              const at = now.posAtCoords({
                x: event.clientX,
                y: event.clientY,
              });
              void take(now, files, at ?? undefined);
              return true;
            },
          }),
          EditorView.updateListener.of((change) => {
            if (change.docChanged) {
              written.current = change.state.doc.toString();
              latest.current.onText(written.current);
            }
            if (change.docChanged || change.selectionSet)
              setLit((now) => {
                const next = litAt(change.state);
                return same(now, next) ? now : next;
              });
          }),
        ],
      }),
    });
    setView(made);
    if (autoFocus || start) {
      made.contentDOM.focus({ preventScroll: true });
      const top = made.coordsAtPos(made.state.selection.main.head)?.top;
      if (start?.y !== undefined && top !== undefined)
        scrolls(parent)?.scrollBy({
          top: top - start.y + 12,
          behavior: "instant",
        });
    }
    return () => made.destroy();
  }, []);

  useEffect(() => {
    if (!view || value === written.current) return;
    written.current = value;
    view.dispatch({
      annotations: Transaction.addToHistory.of(false),
      changes: { from: 0, insert: value, to: view.state.doc.length },
    });
  }, [value, view]);

  const tools = (
    <Toolbar
      busy={busy}
      end={end}
      kit={kit}
      lit={lit}
      onFiles={(files) => view && void take(view, files)}
      onPicked={setPicked}
      picked={picked}
      pictures={Boolean(pictures)}
      view={view}
      works={Boolean(works)}
    />
  );
  return (
    <div
      className={cn("writer", className)}
      data-over={over || undefined}
      data-toolbar={toolbar}
    >
      {bar === undefined ? tools : bar && createPortal(tools, bar)}
      <div ref={box} />
    </div>
  );
}
