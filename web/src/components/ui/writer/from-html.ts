import type { Range } from "./syntax";

const WRITTEN =
  /^#{1,6} |\*\*[^*\n]+\*\*|\]\((?:https?:|media:|\/|#)|^!!!|^->|^```|^\|? ?:?-{3,}|%%|^> |^[-*] \S/m;

const FORMATTED =
  /<(?:h[1-6]|b|strong|i|em|a|img|ul|ol|li|blockquote|table|pre|hr|del|s|u|mark|code)\b/i;

// answers null when the plain copy should be kept, as with text already written in Markdown
export function pastedText(plain: string, html: string): string | null {
  if (!html || WRITTEN.test(plain) || !FORMATTED.test(html)) return null;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const one of body.querySelectorAll("script, style, title, meta"))
    one.remove();
  const text = blocks(body, "")
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}

const BLOCKS =
  "address article aside blockquote center dd details div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table ul".split(
    " ",
  );
const isBlock = (node: Node) => BLOCKS.includes(node.nodeName.toLowerCase());

// Google Docs wraps a whole page in one bold tag, so an inline tag can hold blocks
function blocks(box: Node, indent: string): string[] {
  const out: string[] = [];
  let line = "";
  const flush = () => {
    const words = line
      .replace(/[ \t]+/g, " ")
      .replace(/ ?\n ?/g, "\n")
      .trim();
    if (words) out.push(indented(words, indent));
    line = "";
  };
  for (const node of box.childNodes) {
    if (!isBlock(node)) {
      if (node instanceof Element && node.querySelector(BLOCKS.join(","))) {
        flush();
        out.push(...blocks(node, indent));
      } else line += inline(node);
      continue;
    }
    flush();
    const one = node as HTMLElement;
    const tag = one.nodeName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const words = inlineOf(one).replace(/\s+/g, " ").trim();
      if (words) out.push(`${indent}${"#".repeat(Number(tag[1]))} ${words}`);
    } else if (tag === "hr") out.push(`${indent}---`);
    else if (tag === "pre")
      out.push(
        indented(
          `\`\`\`\n${(one.textContent ?? "").replace(/\n$/, "")}\n\`\`\``,
          indent,
        ),
      );
    else if (tag === "blockquote")
      out.push(
        indented(blocks(one, "").join("\n\n").replace(/^/gm, "> "), indent),
      );
    else if (tag === "ul" || tag === "ol") out.push(list(one, indent));
    else if (tag === "table") out.push(indented(table(one), indent));
    else out.push(...blocks(one, indent));
  }
  flush();
  return out.filter(Boolean);
}

const indented = (text: string, indent: string) =>
  indent ? text.replace(/^(?=.)/gm, indent) : text;

function list(box: HTMLElement, indent: string): string {
  const numbered = box.nodeName === "OL";
  let count = numbered ? Number(box.getAttribute("start") ?? 1) : 0;
  return [...box.children]
    .flatMap((item) => {
      if (item.nodeName === "UL" || item.nodeName === "OL")
        return [list(item as HTMLElement, `${indent}    `)];
      const [first = "", ...rest] = blocks(item, "");
      const check = item.querySelector<HTMLInputElement>(
        ":scope > input[type=checkbox], :scope > label > input[type=checkbox]",
      );
      const sign = `${numbered ? `${count++}.` : "-"} ${check ? (check.checked ? "[x] " : "[ ] ") : ""}`;
      return [
        [
          indented(sign + first.replace(/\n/g, `\n    `), indent),
          ...rest.map((one) => indented(one, `${indent}    `)),
        ].join("\n"),
      ];
    })
    .join("\n");
}

function table(box: HTMLElement): string {
  const rows = [...(box as HTMLTableElement).rows].map((row) =>
    [...row.cells].map((cell) =>
      inlineOf(cell)
        .trim()
        .replace(/\s*\n\s*/g, "\\n")
        .replace(/\|/g, "\\|"),
    ),
  );
  const wide = Math.max(0, ...rows.map((row) => row.length));
  if (!wide) return "";
  const line = (cells: string[]) =>
    `| ${Array.from({ length: wide }, (_, at) => cells[at] ?? "").join(" | ")} |`;
  const [head, ...rest] = rows;
  return [line(head), line(Array(wide).fill("---")), ...rest.map(line)].join(
    "\n",
  );
}

const inlineOf = (box: Node): string =>
  [...box.childNodes].map(inline).join("");

function wrapped(words: string, sign: string): string {
  const { from, to } = edges(words);
  if (from === to) return words;
  return (
    words.slice(0, from) +
    words
      .slice(from, to)
      .split("\n")
      .map((one) => (one.trim() ? sign + one.trim() + sign : one))
      .join("\n") +
    words.slice(to)
  );
}

function edges(words: string): Range {
  const from = words.length - words.trimStart().length;
  return { from, to: Math.max(from, words.trimEnd().length) };
}

function inline(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (!(node instanceof HTMLElement)) return "";
  const tag = node.nodeName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "img") {
    const source = node.getAttribute("src") ?? "";
    const alt = (node.getAttribute("alt") ?? "").replace(/[[\]\n]/g, " ");
    return /^https?:/.test(source) ? `![${alt}](${source})` : "";
  }
  if (tag === "code") {
    const words = node.textContent ?? "";
    return words && !words.includes("`") ? `\`${words}\`` : words;
  }
  let words = inlineOf(node);
  if (!words.trim()) return words;
  if (tag === "a") {
    const href = node.getAttribute("href") ?? "";
    const { from, to } = edges(words);
    return /^(?:https?:|mailto:)/.test(href)
      ? `${words.slice(0, from)}[${words.slice(from, to)}](${href.replace(/[()\s]/g, encodeURIComponent)})${words.slice(to)}`
      : words;
  }
  const { fontStyle, fontWeight, textDecorationLine: line } = node.style;
  if (tag === "mark") words = wrapped(words, "==");
  if (/^(?:s|del|strike)$/.test(tag) || line.includes("line-through"))
    words = wrapped(words, "~~");
  if (/^(?:i|em)$/.test(tag) || fontStyle === "italic")
    words = wrapped(words, "_");
  const heavy = Number(fontWeight) >= 600 || fontWeight === "bold";
  if ((/^(?:b|strong)$/.test(tag) && fontWeight !== "normal") || heavy)
    words = wrapped(words, "**");
  return words;
}
