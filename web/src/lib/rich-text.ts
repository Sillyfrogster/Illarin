import type { PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

export type RichInline =
  | { kind: "text"; text: string }
  | { kind: "break" }
  | { kind: "code"; text: string }
  | { kind: "emphasis"; children: RichInline[] }
  | { kind: "strong"; children: RichInline[] }
  | { kind: "delete"; children: RichInline[] }
  | { kind: "underline"; children: RichInline[] }
  | { kind: "highlight"; children: RichInline[] }
  | { kind: "spoiler"; children: RichInline[] }
  | { kind: "color"; color: string; children: RichInline[] }
  | { kind: "link"; href: string; children: RichInline[] }
  | RichPicture;

export type RichPicture = {
  kind: "picture";
  address: string;
  alt: string;
  caption?: string;
  width?: string;
  side?: "left" | "right";
};

export type RichAlign = "center" | "right";

export type RichBlock =
  | { kind: "paragraph"; children: RichInline[]; align?: RichAlign }
  | {
      kind: "heading";
      depth: number;
      children: RichInline[];
      align?: RichAlign;
    }
  | { kind: "quote"; children: RichBlock[] }
  | {
      kind: "callout";
      tone: "accent" | "stop";
      title: string;
      children: RichBlock[];
    }
  | {
      kind: "list";
      ordered: boolean;
      start: number;
      items: RichBlock[][];
      checked?: (boolean | null)[];
    }
  | { kind: "code"; text: string; language?: string }
  | { kind: "rule" }
  | { kind: "clear" }
  | {
      kind: "table";
      head: RichInline[][] | null;
      rows: RichInline[][][];
    };

type RichText = {
  blocks: RichBlock[];
  formattingRemoved: boolean;
};

// a color keeps its hue and is made light or dark enough to read on the page
export const readable = (color: string) =>
  `light-dark(oklch(from ${color} min(l, 0.52) c h), oklch(from ${color} max(l, 0.72) c h))`;

/** How many parsed texts stay cached; a page re-renders the same texts on every keystroke, and parsing is the costly part. */
const READ_CACHE_LIMIT = 800;
const readCache = new Map<string, RichText>();

export function readRichText(source: string): RichText {
  const cached = readCache.get(source);
  if (cached) return cached;
  const read = parseRichText(source);
  if (readCache.size >= READ_CACHE_LIMIT) {
    const oldest = readCache.keys().next().value;
    if (oldest !== undefined) readCache.delete(oldest);
  }
  readCache.set(source, read);
  return read;
}

function parseRichText(source: string): RichText {
  const stripped = stripHtml(source);
  const removed = { formatting: stripped.removed };
  const blocks = readRentry(stripped.text, removed);
  const shallowest = shallowestHeading(blocks) ?? 1;
  return {
    blocks: shallowest > 1 ? raiseHeadings(blocks, shallowest - 1) : blocks,
    formattingRemoved: removed.formatting,
  };
}

function shallowestHeading(blocks: RichBlock[]): number | null {
  const depths: number[] = [];
  for (const block of blocks) {
    if (block.kind === "heading") depths.push(block.depth);
    if (block.kind === "quote" || block.kind === "callout") {
      const inner = shallowestHeading(block.children);
      if (inner !== null) depths.push(inner);
    }
    if (block.kind === "list") {
      for (const item of block.items) {
        const inner = shallowestHeading(item);
        if (inner !== null) depths.push(inner);
      }
    }
  }
  return depths.length === 0 ? null : Math.min(...depths);
}

function raiseHeadings(blocks: RichBlock[], by: number): RichBlock[] {
  return blocks.map((block) => {
    if (block.kind === "heading") return { ...block, depth: block.depth - by };
    if (block.kind === "quote" || block.kind === "callout") {
      return { ...block, children: raiseHeadings(block.children, by) };
    }
    if (block.kind === "list") {
      return {
        ...block,
        items: block.items.map((item) => raiseHeadings(item, by)),
      };
    }
    return block;
  });
}

const DISABLED = {
  disable: { null: ["codeIndented", "htmlFlow", "htmlText"] },
};

type Removed = { formatting: boolean };

export function parseMarkdown(source: string) {
  return fromMarkdown(source, {
    extensions: [DISABLED, gfm({ singleTilde: false })],
    mdastExtensions: [gfmFromMarkdown()],
  });
}

function readMarkdown(source: string, removed: Removed): RichBlock[] {
  return readBlocks(parseMarkdown(source).children, removed);
}

const CALLOUT = /^!!!\s*(\w+)?(?:[ \t]+(.*))?$/;
const CALLOUT_BODY = /^(?: {4}|\t)/;
const CONTENTS = /^\s*\[TOC\d?\]\s*$/i;
const CLEAR = /^\s*!;\s*$/;
const STOP_TONES = new Set(["warning", "danger", "caution", "error"]);

/** Reads rentry's callouts, contents markers and colour marks around the Markdown, outside fenced code. */
function readRentry(source: string, removed: Removed): RichBlock[] {
  const blocks: RichBlock[] = [];
  let pending: string[] = [];
  const flush = () => {
    if (pending.length > 0)
      blocks.push(...readMarkdown(pending.join("\n"), removed));
    pending = [];
  };
  for (const run of fencedRuns(source)) {
    if (run.fenced) {
      pending.push(run.text);
      continue;
    }
    const lines = run.text.split("\n");
    for (let at = 0; at < lines.length; at++) {
      const line = lines[at];
      const callout = CALLOUT.exec(line);
      if (CLEAR.test(line)) {
        flush();
        blocks.push({ kind: "clear" });
        continue;
      }
      if (!callout) {
        if (!CONTENTS.test(line)) pending.push(line);
        continue;
      }
      flush();
      const body: string[] = [];
      while (at + 1 < lines.length && CALLOUT_BODY.test(lines[at + 1])) {
        body.push(lines[++at].replace(CALLOUT_BODY, ""));
      }
      const rest = (callout[2] ?? "").trim();
      const words = body.length > 0 ? body.join("\n") : rest;
      blocks.push({
        kind: "callout",
        tone: STOP_TONES.has((callout[1] ?? "").toLowerCase())
          ? "stop"
          : "accent",
        title: body.length > 0 ? rest : "",
        children: readRentry(words, removed),
      });
    }
  }
  flush();
  return blocks.flatMap(aligned);
}

// a line of only pictures becomes a block of its own, so they are drawn whole
function aligned(block: RichBlock): RichBlock[] {
  if (block.kind === "heading")
    return [{ ...block, align: alignment(block.children) }];
  if (block.kind !== "paragraph") return [block];
  const lines: RichInline[][] = [[]];
  for (const node of block.children) {
    if (node.kind === "break") lines.push([]);
    else lines[lines.length - 1].push(node);
  }
  const sides = lines.map(alignment);
  const shared = sides.some(Boolean) ? undefined : alignment(block.children);
  const out: (typeof block)[] = [];
  let joins = false;
  lines.forEach((line, at) => {
    const align = sides[at] ?? shared;
    const floats = line.filter((one) => one.kind === "picture" && one.side);
    const rest = line.filter((one) => !floats.includes(one));
    if (floats.length) out.push({ ...block, children: floats });
    if (floats.length && isBlank(rest)) {
      joins = false;
      return;
    }
    const pictured =
      rest.some(isPicture) && isBlank(rest.filter((one) => !isPicture(one)));
    const before = out.at(-1);
    if (
      before &&
      joins &&
      !floats.length &&
      !pictured &&
      before.align === align
    )
      before.children.push({ kind: "break" }, ...rest);
    else out.push({ ...block, align, children: rest });
    joins = !pictured;
  });
  return out;
}

const isPicture = (node: RichInline): boolean =>
  node.kind === "picture" ||
  (node.kind === "link" &&
    node.children.length === 1 &&
    node.children[0].kind === "picture");

// Rentry centers what sits between -> and <-, and right-aligns what sits between -> and ->
function alignment(nodes: RichInline[]): RichAlign | undefined {
  const first = edgeText(nodes, "first");
  const last = edgeText(nodes, "last");
  if (!first || !last || !first.text.trimStart().startsWith("->")) return;
  const ending = last.text.trimEnd();
  const side = ending.endsWith("<-")
    ? "center"
    : ending.endsWith("->")
      ? "right"
      : undefined;
  if (!side || (first === last && ending.trimStart().length < 4)) return;
  last.text = ending.slice(0, -2).trimEnd();
  first.text = first.text.trimStart().slice(2).trimStart();
  return side;
}

function edgeText(
  nodes: RichInline[],
  edge: "first" | "last",
): { kind: "text"; text: string } | null {
  const node = edge === "first" ? nodes[0] : nodes.at(-1);
  if (!node) return null;
  if (node.kind === "text") return node;
  if ("children" in node && node.kind !== "link")
    return edgeText(node.children, edge);
  return null;
}

function readBlocks(nodes: RootContent[], removed: Removed): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "paragraph": {
        const children = readInline(node.children, removed);
        if (!isBlank(children)) blocks.push({ kind: "paragraph", children });
        break;
      }
      case "heading": {
        const children = readInline(node.children, removed);
        if (!isBlank(children)) {
          blocks.push({ kind: "heading", depth: node.depth, children });
        }
        break;
      }
      case "blockquote": {
        const children = readBlocks(node.children, removed);
        if (children.length > 0) blocks.push({ kind: "quote", children });
        break;
      }
      case "list": {
        const held = node.children
          .map((item) => ({
            blocks: readBlocks(item.children, removed),
            checked: item.checked ?? null,
          }))
          .filter((item) => item.blocks.length > 0);
        if (held.length > 0) {
          const checked = held.map((item) => item.checked);
          blocks.push({
            kind: "list",
            ordered: node.ordered ?? false,
            start: node.start ?? 1,
            items: held.map((item) => item.blocks),
            ...(checked.some((one) => one !== null) ? { checked } : {}),
          });
        }
        break;
      }
      case "thematicBreak":
        blocks.push({ kind: "rule" });
        break;
      case "code": {
        if (node.value.trim() !== "") {
          blocks.push({
            kind: "code",
            text: node.value,
            ...(node.lang ? { language: node.lang } : null),
          });
        }
        break;
      }
      case "table": {
        const [head = [], ...rows] = node.children.map((row) =>
          row.children.map((cell) =>
            readInline(cell.children, removed).flatMap(cellLines),
          ),
        );
        blocks.push({
          kind: "table",
          head: head.every(isBlank) ? null : head,
          rows,
        });
        break;
      }
      case "definition":
      case "footnoteDefinition":
        break;
      default: {
        removed.formatting = true;
        const words = flatten(node);
        if (words.trim() !== "") {
          blocks.push({ kind: "paragraph", children: readLines(words) });
        }
      }
    }
  }
  return blocks;
}

function readInline(nodes: PhrasingContent[], removed: Removed): RichInline[] {
  return marked(sized(readNodes(nodes, removed)));
}

function readNodes(nodes: PhrasingContent[], removed: Removed): RichInline[] {
  const children: RichInline[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        children.push(...readLines(node.value));
        break;
      case "emphasis":
        children.push({
          kind: "emphasis",
          children: readInline(node.children, removed),
        });
        break;
      case "strong":
        children.push({
          kind: "strong",
          children: readInline(node.children, removed),
        });
        break;
      case "delete":
        children.push({
          kind: "delete",
          children: readInline(node.children, removed),
        });
        break;
      case "inlineCode":
        children.push({ kind: "code", text: node.value });
        break;
      case "break":
        children.push({ kind: "break" });
        break;
      case "link": {
        const href = readHref(node.url);
        const inner = readInline(node.children, removed);
        if (href) {
          children.push({ kind: "link", href, children: inner });
        } else {
          removed.formatting = true;
          children.push(...inner);
        }
        break;
      }
      case "image": {
        const picture = readPicture(node.url, node.alt, node.title);
        if (picture) children.push(picture);
        else {
          removed.formatting = true;
          children.push(...readLines(node.alt ?? ""));
        }
        break;
      }
      case "imageReference":
        removed.formatting = true;
        children.push(...readLines(node.alt ?? ""));
        break;
      case "linkReference":
        removed.formatting = true;
        children.push(...readInline(node.children, removed));
        break;
      default:
        removed.formatting = true;
        children.push(...readLines(flatten(node)));
    }
  }
  return children;
}

const PICTURE = /^(?:media:[0-9a-f-]{36}|https?:\/\/[^\s]+)$/i;

function readPicture(
  url: string,
  alt?: string | null,
  title?: string | null,
): RichPicture | null {
  const [address, side] = url.trim().split(/#(left|right)$/i);
  if (!PICTURE.test(address)) return null;
  return {
    kind: "picture",
    address,
    alt: alt ?? "",
    ...(title ? { caption: title } : {}),
    ...(side ? { side: side.toLowerCase() as "left" | "right" } : {}),
  };
}

const SIZE = /^\{\s*(\d+(?:\.\d+)?)(px|%|vw)?\s*(?::[^}\n]*)?\}/;

// Rentry writes a picture's size right after it, as in {300px:200px}, or a width alone
function sized(nodes: RichInline[]): RichInline[] {
  const out: RichInline[] = [];
  for (const node of nodes) {
    const before = out.at(-1);
    const size =
      node.kind === "text" && before?.kind === "picture"
        ? SIZE.exec(node.text)
        : null;
    if (node.kind !== "text" || before?.kind !== "picture" || !size) {
      out.push(node);
      continue;
    }
    const most = size[2] === "%" || size[2] === "vw" ? 100 : 4000;
    const unit = size[2] === "%" || size[2] === "vw" ? "%" : "px";
    const wide = Math.min(most, Number(size[1]));
    if (wide > 0) before.width = `${wide}${unit}`;
    const rest = node.text.slice(size[0].length);
    if (rest) out.push({ kind: "text", text: rest });
  }
  return out;
}

const COLOR = /%(#[0-9a-f]{3,8}|[a-z]+)%/i;
const UNDERLINE = /!~(?:[^;~\n]*;(?:[^;~\n]*;){0,3}(?=\s))?/;
const OPENINGS = new RegExp(
  `${COLOR.source}|(==)(?=[^\\s=])|(${UNDERLINE.source})|(!>)`,
  "i",
);

// Rentry's own marks, where one left open is only words
function marked(nodes: RichInline[]): RichInline[] {
  const out: RichInline[] = [];
  const rest = [...nodes];
  while (rest.length > 0) {
    const node = rest.shift() as RichInline;
    if (node.kind !== "text") {
      out.push(node);
      continue;
    }
    const open = OPENINGS.exec(node.text);
    if (!open) {
      out.push(node);
      continue;
    }
    const [mark, color, highlight, underline] = open;
    const after = node.text.slice(open.index + mark.length);
    const inside = after
      ? [{ kind: "text", text: after } as const, ...rest]
      : rest;
    const closing = color ? "%%" : highlight ? "==" : underline ? "~!" : null;
    const split =
      closing === null ? toLineEnd(inside) : toMark(inside, closing);
    const before = node.text.slice(0, open.index);
    if (!split || split.held.length === 0) {
      out.push({ kind: "text", text: before + mark });
      if (after) rest.unshift({ kind: "text", text: after });
      continue;
    }
    if (before) out.push({ kind: "text", text: before });
    const children = marked(split.held);
    if (color) out.push({ kind: "color", color, children });
    else if (highlight) out.push({ kind: "highlight", children });
    else if (underline) out.push({ kind: "underline", children });
    else out.push({ kind: "spoiler", children });
    rest.splice(0, rest.length, ...split.left);
  }
  return out;
}

type Split = { held: RichInline[]; left: RichInline[] };

// a color inside a color closes first
function toMark(nodes: RichInline[], mark: string): Split | null {
  let deep = 0;
  for (const [index, node] of nodes.entries()) {
    if (node.kind === "break" && mark === "==") return null;
    if (node.kind !== "text") continue;
    const tokens = new RegExp(
      mark === "%%" ? `${COLOR.source}|%%` : mark.replace(/[!]/g, "\\$&"),
      "gi",
    );
    for (const token of node.text.matchAll(tokens)) {
      if (token[0] !== mark) deep += 1;
      else if (deep > 0) deep -= 1;
      else {
        const held = nodes.slice(0, index);
        const start = node.text.slice(0, token.index);
        const end = node.text.slice(token.index + mark.length);
        if (start) held.push({ kind: "text", text: start });
        const left = nodes.slice(index + 1);
        if (end) left.unshift({ kind: "text", text: end });
        return { held, left };
      }
    }
  }
  return null;
}

function toLineEnd(nodes: RichInline[]): Split {
  const end = nodes.findIndex((node) => node.kind === "break");
  return end < 0
    ? { held: nodes, left: [] }
    : { held: nodes.slice(0, end), left: nodes.slice(end) };
}

// a table row is one line, so a break inside a cell is written as \n
function cellLines(node: RichInline): RichInline[] {
  return node.kind === "text"
    ? readLines(node.text.replace(/\s*\\n\s*/g, "\n"))
    : [node];
}

function readLines(value: string): RichInline[] {
  const children: RichInline[] = [];
  value.split("\n").forEach((part, index) => {
    if (index > 0) children.push({ kind: "break" });
    if (part !== "") children.push({ kind: "text", text: part });
  });
  return children;
}

function isBlank(children: RichInline[]): boolean {
  return children.every((child) => {
    if (child.kind === "break") return true;
    if (child.kind === "text" || child.kind === "code") {
      return child.text.trim() === "";
    }
    if (child.kind === "link" || child.kind === "picture") return false;
    return isBlank(child.children);
  });
}

function flatten(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const branch = node as { value?: unknown; children?: unknown };
  if (typeof branch.value === "string") return branch.value;
  if (!Array.isArray(branch.children)) return "";
  return branch.children.map(flatten).join("");
}

const FOLLOWABLE_SCHEMES = new Set(["http", "https", "mailto"]);

function readHref(url: string): string | null {
  const cleaned = url.replace(/[\s\p{Cc}]/gu, "");
  if (cleaned === "") return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
  if (scheme) {
    return FOLLOWABLE_SCHEMES.has(scheme[1].toLowerCase()) ? cleaned : null;
  }
  return cleaned.startsWith("/") && !cleaned.startsWith("//") ? cleaned : null;
}

const DISCARDED = /<(script|style|svg)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

const IMAGE = /<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i")
    .exec(tag)
    ?.slice(1)
    .find((one) => one !== undefined) ?? "";

const COMMENT_OR_TAG =
  /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s(?:"[^"]*"|'[^']*'|[^'">])*)?\/?>/g;

/** Reduces HTML to its words everywhere except inside a fenced code block. */
function stripHtml(source: string): { text: string; removed: boolean } {
  let removed = false;
  const runs = fencedRuns(source).map((run) => {
    if (run.fenced) return run.text;
    const reduced = reduceHtml(run.text);
    removed ||= reduced.removed;
    return reduced.text;
  });
  if (!removed) return { text: source, removed: false };
  return { text: runs.join("\n").trim(), removed };
}

// an escaped backtick and one left open are matched too, so neither starts code further on
const CODE =
  /^[ \t>]+(`{3,}(?!.*`)|~{3,}(?!~))[^\n]*\n[\s\S]*?^[ \t>]*\1[ \t]*$|\\[\\`]|(`+)(?!`)[^\n]*?[^`\n]\2(?!`)|`+/gm;

// a tag written as code is words, so code is set aside while tags are removed
function reduceHtml(source: string): { text: string; removed: boolean } {
  let removed = false;
  const code: string[] = [];
  let text = source.replace(CODE, (one) => `\uE000${code.push(one) - 1}\uE000`);
  text = text.replace(DISCARDED, () => {
    removed = true;
    return "";
  });
  text = text.replace(/<br\s*\/?>/gi, (_, at: number) =>
    /^[^\n]*\|/.test(text.slice(text.lastIndexOf("\n", at) + 1, at))
      ? "\\n"
      : "\n",
  );
  text = text.replace(IMAGE, (tag) => {
    const src = attribute(tag, "src");
    if (!/^https?:/i.test(src)) return tag;
    const alt = attribute(tag, "alt").replace(/[[\]\n]/g, " ");
    const width = Number.parseInt(attribute(tag, "width"), 10);
    return `![${alt}](${src.replace(/[\s()]/g, encodeURIComponent)})${width > 0 ? `{${width}px}` : ""}`;
  });
  text = text.replace(COMMENT_OR_TAG, (match: string, name?: string) => {
    if (name === undefined) {
      removed = true;
      return "";
    }
    const tag = name.toLowerCase();
    if (!HTML_ELEMENTS.has(tag)) return match;
    removed = true;
    return BLOCK_ELEMENTS.has(tag) ? "\n" : "";
  });
  if (!removed) return { text: source, removed: false };
  const flat = text
    .split("\n")
    .map((line) => line.trim())
    .join("\n");
  return {
    text: flat
      .replace(/\n{3,}/g, "\n\n")
      .replace(/\uE000(\d+)\uE000/g, (_, at) => code[at] ?? ""),
    removed,
  };
}

const FENCE = /^ {0,3}(`{3,}(?!.*`)|~{3,})/;

/** Splits writing into runs of lines inside and outside fenced code blocks. */
function fencedRuns(source: string): { text: string; fenced: boolean }[] {
  const runs: { lines: string[]; fenced: boolean }[] = [];
  let open: string | null = null;
  for (const line of source.split("\n")) {
    const fence = FENCE.exec(line)?.[1];
    const fenced = open !== null || fence !== undefined;
    const last = runs.at(-1);
    if (last?.fenced === fenced) last.lines.push(line);
    else runs.push({ lines: [line], fenced });
    if (open === null) {
      open = fence ?? null;
    } else if (fence?.[0] === open[0] && fence.length >= open.length) {
      open = line.trim() === fence ? null : open;
    }
  }
  return runs.map((run) => ({
    text: run.lines.join("\n"),
    fenced: run.fenced,
  }));
}

const HTML_ELEMENTS = new Set(
  `a abbr acronym address applet area article aside audio b base basefont bdi
   bdo bgsound big blink blockquote body br button canvas caption center cite
   code col colgroup data datalist dd del details dfn dialog dir div dl dt em
   embed fieldset figcaption figure font footer form frame frameset h1 h2 h3 h4
   h5 h6 head header hgroup hr html i iframe image img input ins kbd keygen
   label legend li link listing main map mark marquee math menu menuitem meta
   meter nav nobr noembed noframes noscript object ol optgroup option output p
   param picture plaintext pre progress q rb rp rt rtc ruby s samp script search
   section select slot small source spacer span strike strong style sub summary
   sup svg table tbody td template textarea tfoot th thead time title tr track
   tt u ul var video wbr xmp`.split(/\s+/),
);

const BLOCK_ELEMENTS = new Set(
  `address article aside blockquote br caption center dd details dialog dir div
   dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup
   hr legend li main marquee menu nav ol p pre section summary table tbody td
   tfoot th thead tr ul`.split(/\s+/),
);
