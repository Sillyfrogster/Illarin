"use client";

import type { EditorView } from "@codemirror/view";
import {
  AlignCenter,
  Bold,
  Code,
  FileText,
  GalleryVertical,
  Heading,
  Heading2,
  ImagePlus,
  Info,
  Italic,
  Link,
  List,
  ListOrdered,
  type LucideIcon,
  Minus,
  Plus,
  SquareCode,
  Strikethrough,
  Table,
  TextQuote,
  Trash2,
  Unlink,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn, focusRing } from "@/lib/cn";
import { Button } from "../button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../dropdown-menu";
import { Field } from "../field";
import { Input } from "../input";
import { Popover, PopoverAnchor, PopoverContent } from "../popover";
import { Segmented } from "../segmented";
import { Spinner } from "../spinner";
import { Tooltip } from "../tooltip";
import {
  insertBlock,
  type Shape,
  setLink,
  toggleMark,
  toggleShape,
} from "./commands";
import { SIZE } from "./looks";
import { around, each, type Mark, rangeOf, treeOf } from "./syntax";
import { WorkPanel } from "./WorkPanel";

// page allows everything, file only what every app can show, and short a few lines about someone
export type Kit = "page" | "file" | "short";
export type Lit = { marks: Mark[]; shapes: Shape[] };

const FILES = ".md,.markdown,.txt";
const PICTURES = "image/png,image/jpeg,image/webp,image/gif";
const GRID = "| Heading | Heading |\n| --- | --- |\n|  |  |\n|  |  |";

type Tool = {
  Icon: LucideIcon;
  keys?: string;
  kits: Kit[];
  label: string;
} & ({ mark: Exclude<Mark, "link"> } | { shape: Shape });

const TOOLS: Tool[] = [
  { Icon: Heading, kits: ["page", "file"], label: "Heading", shape: "heading" },
  {
    Icon: Bold,
    keys: "B",
    kits: ["page", "file", "short"],
    label: "Bold",
    mark: "strong",
  },
  {
    Icon: Italic,
    keys: "I",
    kits: ["page", "file", "short"],
    label: "Italic",
    mark: "emphasis",
  },
];

const LINES: Tool[] = [
  {
    Icon: List,
    kits: ["page", "file", "short"],
    label: "List",
    shape: "bullet",
  },
  {
    Icon: ListOrdered,
    kits: ["page", "file"],
    label: "Numbered list",
    shape: "numbered",
  },
  { Icon: TextQuote, kits: ["page", "file"], label: "Quote", shape: "quote" },
];

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function Toolbar({
  busy,
  end,
  kit,
  lit,
  onFiles,
  onPicked,
  picked,
  pictures,
  view,
  works,
}: {
  busy: boolean;
  end?: ReactNode;
  kit: Kit;
  lit: Lit;
  onFiles: (files: File[]) => void;
  onPicked: (at?: number) => void;
  picked?: number;
  pictures: boolean;
  view?: EditorView;
  works: boolean;
}) {
  const [finding, setFinding] = useState(false);
  const [linking, setLinking] = useState(false);
  const images = useRef<HTMLInputElement>(null);
  const pages = useRef<HTMLInputElement>(null);
  const draw = (tool: Tool) => {
    if (!tool.kits.includes(kit)) return null;
    const on =
      "mark" in tool
        ? lit.marks.includes(tool.mark)
        : lit.shapes.includes(tool.shape);
    return (
      <ToolButton
        Icon={tool.Icon}
        key={tool.label}
        keys={tool.keys}
        label={tool.label}
        on={on}
        onClick={() => {
          if (!view) return;
          if ("mark" in tool) toggleMark(view, tool.mark);
          else toggleShape(view, tool.shape);
        }}
      />
    );
  };
  return (
    <div className="writer-bar">
      <div aria-label="Formatting" className="writer-tools" role="toolbar">
        {TOOLS.map(draw)}
        <Popover onOpenChange={setLinking} open={linking}>
          <PopoverAnchor asChild>
            <span className="contents">
              <ToolButton
                Icon={Link}
                label="Link"
                on={lit.marks.includes("link")}
                onClick={() => setLinking(true)}
              />
            </span>
          </PopoverAnchor>
          {linking && view ? (
            <LinkPanel onClose={() => setLinking(false)} view={view} />
          ) : null}
        </Popover>
        {LINES.map(draw)}
        {pictures ? (
          <ToolButton
            Icon={ImagePlus}
            label="Picture"
            onClick={() => images.current?.click()}
          />
        ) : null}
        {works ? (
          <Popover onOpenChange={setFinding} open={finding}>
            <PopoverAnchor asChild>
              <span className="flex">
                <ToolButton
                  Icon={GalleryVertical}
                  label="A work from Illarin"
                  onClick={() => setFinding(true)}
                />
              </span>
            </PopoverAnchor>
            {finding && view ? (
              <WorkPanel onClose={() => setFinding(false)} view={view} />
            ) : null}
          </Popover>
        ) : null}
        {kit === "short" || !view ? null : (
          <More
            kit={kit}
            lit={lit}
            onOpenFile={() => pages.current?.click()}
            view={view}
          />
        )}
        {busy ? (
          <output className="flex items-center gap-2 px-2 text-meta whitespace-nowrap text-mute">
            <Spinner /> Adding pictures
          </output>
        ) : null}
      </div>
      {end ? <div className="writer-end">{end}</div> : null}
      {view && picked !== undefined ? (
        <PicturePanel at={picked} onClose={() => onPicked()} view={view} />
      ) : null}
      <input
        accept={PICTURES}
        hidden
        multiple
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
        ref={images}
        type="file"
      />
      <input
        accept={FILES}
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
        ref={pages}
        type="file"
      />
    </div>
  );
}

function ToolButton({
  Icon,
  keys,
  label,
  on = false,
  onClick,
}: {
  Icon: LucideIcon;
  keys?: string;
  label: string;
  on?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip
      content={keys ? `${label} (${isMac() ? "⌘" : "Ctrl+"}${keys})` : label}
    >
      <button
        aria-label={label}
        aria-pressed={on}
        className={cn("writer-tool", focusRing)}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
        type="button"
      >
        <Icon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

function More({
  kit,
  lit,
  onOpenFile,
  view,
}: {
  kit: Kit;
  lit: Lit;
  onOpenFile: () => void;
  view: EditorView;
}) {
  const act = useRef<() => void>(undefined);
  const rows: {
    Icon: LucideIcon;
    label: string;
    on?: boolean;
    page?: boolean;
    run: () => void;
  }[] = [
    {
      Icon: Heading2,
      label: "Small heading",
      on: lit.shapes.includes("subheading"),
      run: () => toggleShape(view, "subheading"),
    },
    {
      Icon: Strikethrough,
      label: "Crossed out",
      on: lit.marks.includes("delete"),
      run: () => toggleMark(view, "delete"),
    },
    {
      Icon: AlignCenter,
      label: "Centered",
      on: lit.shapes.includes("center"),
      page: true,
      run: () => toggleShape(view, "center"),
    },
    {
      Icon: Info,
      label: "Box",
      on: lit.shapes.includes("callout"),
      page: true,
      run: () => toggleShape(view, "callout"),
    },
    {
      Icon: Minus,
      label: "Line",
      run: () => insertBlock(view, "---"),
    },
    {
      Icon: Table,
      label: "Table",
      run: () => insertBlock(view, GRID, 2),
    },
    {
      Icon: Code,
      label: "Code",
      on: lit.marks.includes("inlineCode"),
      run: () => toggleMark(view, "inlineCode"),
    },
    {
      Icon: SquareCode,
      label: "Block of code",
      run: () => insertBlock(view, "```\n\n```", 4),
    },
    { Icon: FileText, label: "Open a Markdown file", run: onOpenFile },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="More"
          className={cn("writer-tool", focusRing)}
          type="button"
        >
          <Plus aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        data-writer-panel=""
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (act.current) act.current();
          else view.focus();
          act.current = undefined;
        }}
      >
        {rows
          .filter((one) => kit === "page" || !one.page)
          .map(({ Icon, label, on, run }) => (
            <DropdownMenuItem
              className={on ? "text-accent" : undefined}
              key={label}
              onSelect={() => {
                act.current = run;
              }}
            >
              <Icon aria-hidden="true" /> {label}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const reachable = (typed: string) => {
  const address = typed.trim();
  if (!address || /^(?:https?:|mailto:|\/)/i.test(address)) return address;
  return /^[^\s/]+@[^\s/]+$/.test(address)
    ? `mailto:${address}`
    : `https://${address}`;
};

function LinkPanel({
  onClose,
  view,
}: {
  onClose: () => void;
  view: EditorView;
}) {
  const held = around(view.state, "link");
  const [address, setAddress] = useState(held?.type === "link" ? held.url : "");
  const put = (next: string) => {
    onClose();
    setLink(view, next.replace(/[()\s]/g, encodeURIComponent));
  };
  return (
    <PopoverContent
      align="start"
      data-writer-panel=""
      onCloseAutoFocus={(event) => event.preventDefault()}
      onEscapeKeyDown={(event) => {
        event.stopPropagation();
        view.focus();
      }}
    >
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          put(reachable(address));
        }}
      >
        <Field label="Link to">
          <Input
            autoFocus
            inputMode="url"
            onChange={(event) => setAddress(event.target.value)}
            placeholder="rentry.co/yourpage"
            value={address}
          />
        </Field>
        <div className="flex gap-2">
          <Button disabled={!address.trim()} type="submit" variant="primary">
            {held ? "Change link" : "Add link"}
          </Button>
          {held ? (
            <Button onClick={() => put("")}>
              <Unlink aria-hidden="true" /> Remove
            </Button>
          ) : null}
        </div>
      </form>
    </PopoverContent>
  );
}

const SIZES = [
  { label: "Small", value: "33%" },
  { label: "Medium", value: "66%" },
  { label: "Full", value: "" },
] as const;

function pictureFrom(view: EditorView, at: number) {
  let found:
    | { alt: string; from: number; size: string; to: number; url: string }
    | undefined;
  const text = view.state.doc.toString();
  each(treeOf(view.state.doc), (node) => {
    if (node.type !== "image") return;
    const { from, to } = rangeOf(node);
    if (from !== at) return;
    const size = SIZE.exec(text.slice(to, to + 40));
    found = {
      alt: node.alt ?? "",
      from,
      size: size ? `${size[1]}${size[2] ?? "px"}` : "",
      to: to + (size?.[0].length ?? 0),
      url: node.url,
    };
  });
  return found;
}

function PicturePanel({
  at,
  onClose,
  view,
}: {
  at: number;
  onClose: () => void;
  view: EditorView;
}) {
  const [, redraw] = useState(0);
  const one = pictureFrom(view, at);
  const anchor = useRef<{ getBoundingClientRect: () => DOMRect }>(null);
  anchor.current ??= {
    getBoundingClientRect: () => {
      const spot = view.domAtPos(at);
      const inside = spot.node.childNodes[spot.offset] ?? spot.node;
      const box =
        inside instanceof HTMLElement
          ? inside
          : (inside.parentElement as HTMLElement);
      return (box.querySelector(".w-picture") ?? box).getBoundingClientRect();
    },
  };
  useEffect(() => {
    if (!one) onClose();
  }, [one, onClose]);
  if (!one) return null;
  const put = (alt: string, size: string) => {
    view.dispatch({
      changes: {
        from: one.from,
        insert: `![${alt.replace(/[[\]\n]/g, " ")}](${one.url})${size ? `{${size}}` : ""}`,
        to: one.to,
      },
      userEvent: "input",
    });
    redraw((count) => count + 1);
  };
  const known = SIZES.find((size) => size.value === one.size);
  return (
    <Popover onOpenChange={(open) => !open && onClose()} open>
      <PopoverAnchor virtualRef={anchor as never} />
      <PopoverContent
        className="grid gap-4"
        data-writer-panel=""
        onCloseAutoFocus={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => event.preventDefault()}
        side="bottom"
      >
        <Field label="Description">
          <Input
            onChange={(event) => put(event.target.value, one.size)}
            placeholder="For people who can’t see it"
            value={one.alt}
          />
        </Field>
        <Segmented
          aria-label="Size"
          className="w-full"
          onValueChange={(size) => put(one.alt, size === "full" ? "" : size)}
          options={SIZES.map(({ label, value }) => ({
            label,
            value: value || "full",
          }))}
          value={known ? known.value || "full" : null}
        />
        <Button
          className="-ml-3 justify-self-start text-stop hover:text-stop"
          onClick={() => {
            onClose();
            view.dispatch({
              changes: { from: one.from, to: one.to },
              userEvent: "delete",
            });
            view.focus();
          }}
          variant="ghost"
        >
          <Trash2 aria-hidden="true" /> Remove picture
        </Button>
      </PopoverContent>
    </Popover>
  );
}
