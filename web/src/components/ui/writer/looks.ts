import {
  type EditorState,
  type Extension,
  RangeSet,
  type Range as Spanned,
  StateEffect,
  StateField,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { Heading, Nodes, Paragraph } from "mdast";
import { readable } from "@/lib/rich-text";
import {
  CALLOUT,
  CENTER_END,
  codeLines,
  each,
  HEADING,
  insideOf,
  LIST,
  type Mark,
  QUOTE,
  type Range,
  rangeOf,
  treeOf,
} from "./syntax";
import {
  Bullet,
  CalloutIcon,
  Check,
  type Copies,
  Picture,
  type PictureActs,
  Rule,
  Table,
  Works,
} from "./widgets";

export const setFocus = StateEffect.define<boolean>();
export const setCopies = StateEffect.define<Copies>();

const focused = StateField.define<boolean>({
  create: () => false,
  update: (value, change) =>
    change.effects.find((one) => one.is(setFocus))?.value ?? value,
});

const copying = StateField.define<Copies>({
  create: () => ({}),
  update: (value, change) =>
    change.effects.find((one) => one.is(setCopies))?.value ?? value,
});

type Looks = { all: DecorationSet; whole: RangeSet<Decoration> };

const hidden = Decoration.replace({});
const faint = Decoration.mark({ class: "w-faint" });

const MARKS: Record<Mark, Decoration> = {
  strong: Decoration.mark({ class: "w-strong" }),
  emphasis: Decoration.mark({ class: "w-emphasis" }),
  delete: Decoration.mark({ class: "w-delete" }),
  inlineCode: Decoration.mark({ class: "w-ticks" }),
  link: Decoration.mark({ class: "w-link" }),
};

const isMark = (type: string): type is Mark => type in MARKS;

// a line can hold several pictures, and each can sit inside a link
const PICTURES =
  /\[?!\[[^\]\n]*\]\([^)\n]*\)(?:\{[^}\n]*\})?(?:\]\([^)\n]*\))?/g;

export const SIZE = /^\{\s*(\d+(?:\.\d+)?)(px|%|vw)?\s*(?::[^}\n]*)?\}/;

const RENTRY: [RegExp, (found: RegExpExecArray) => Decoration][] = [
  [
    /(%(#[0-9a-f]{3,8}|[a-z]+)%)(.+?)(%%)/gi,
    (found) =>
      Decoration.mark({
        attributes: {
          style: `color: ${readable(found[2])}`,
        },
      }),
  ],
  [/(==)()(?=[^\s=])(.+?)(==)/g, () => Decoration.mark({ class: "w-lit" })],
  [
    /(!~((?:[^;~\n]*;){0,4}(?=\s))?)(.+?)(~!)/g,
    () => Decoration.mark({ class: "w-under" }),
  ],
  [/(!>)()(.+)()$/g, () => Decoration.mark({ class: "w-spoiler" })],
];

function build(state: EditorState, acts?: PictureActs): Looks {
  const { doc } = state;
  const text = doc.toString();
  const tree = treeOf(doc);
  const all: Spanned<Decoration>[] = [];
  const whole: Spanned<Decoration>[] = [];
  const quiet: Range[] = [];
  const styled = new Map<number, { classes: Set<string>; deep: number }>();
  const active = state.field(focused);
  const copies = state.field(copying);

  const touched = ({ from, to }: Range) =>
    active &&
    state.selection.ranges.some((one) => one.from <= to && one.to >= from);
  const dress = (at: number, name: string, deep = 0) => {
    const now = styled.get(at) ?? { classes: new Set<string>(), deep: 0 };
    now.classes.add(name);
    now.deep = Math.max(now.deep, deep);
    styled.set(at, now);
  };
  const hide = (from: number, to: number, look: Decoration = hidden) => {
    if (from >= to) return;
    all.push(look.range(from, to));
    whole.push(look.range(from, to));
  };
  const mark = (from: number, to: number, look: Decoration) => {
    if (from < to) all.push(look.range(from, to));
  };
  const linesOf = (node: Nodes) => ({
    first: node.position?.start.line ?? 1,
    last: node.position?.end.line ?? 1,
  });

  let shallowest = 6;
  each(tree, (node) => {
    if (node.type === "heading") shallowest = Math.min(shallowest, node.depth);
  });

  const align = (node: Heading | Paragraph) => {
    const { first, last } = linesOf(node);
    for (let at = first; at <= last; at++) {
      const line = doc.line(at);
      const start = /^[ \t]*(?:#{1,6}[ \t]+)?(->[ \t]*)/.exec(line.text);
      const end = CENTER_END.exec(line.text);
      if (!start || !end || end.index < start[0].length) continue;
      dress(at, end[1] === "<-" ? "w-center" : "w-right");
      hide(
        line.from + start[0].length - start[1].length,
        line.from + start[0].length,
      );
      hide(line.from + end.index, line.to);
    }
  };

  each(tree, (node, above) => {
    const { from, to } = rangeOf(node);
    if (isMark(node.type)) {
      const inside = insideOf(node, text);
      if (inside.from === from && inside.to === to && node.type !== "link")
        return;
      mark(inside.from, inside.to, MARKS[node.type]);
      if (node.type === "link") quiet.push({ from: inside.to, to });
      if (node.type === "inlineCode") quiet.push({ from, to });
      const ends: Range[] = [
        { from, to: inside.from },
        { from: inside.to, to },
      ];
      for (const end of ends) {
        if (node.type !== "link" && touched({ from, to }))
          mark(end.from, end.to, faint);
        else hide(end.from, end.to);
      }
      return;
    }
    switch (node.type) {
      case "heading": {
        const { first, last } = linesOf(node);
        const level = Math.min(3, node.depth - shallowest + 1);
        for (let at = first; at <= last; at++)
          dress(at, `w-heading w-heading-${level}`);
        const line = doc.line(first);
        const sign = HEADING.exec(line.text);
        if (sign) hide(line.from, line.from + sign[0].length);
        align(node);
        break;
      }
      case "paragraph": {
        align(node);
        const alone = above.every((one) => one.type === "root");
        const works = alone && acts?.works?.idsIn(text.slice(from, to));
        if (!works || !works.length || touched({ from, to })) break;
        const { first, last } = linesOf(node);
        const start = doc.line(first).from;
        const end = doc.line(last).to;
        const look = Decoration.replace({
          block: true,
          widget: new Works([...new Set(works)], acts),
        });
        all.push(look.range(start, end));
        whole.push(look.range(start, end));
        quiet.push({ from: start, to: end });
        break;
      }
      case "blockquote": {
        if (above.some((one) => one.type === "blockquote")) break;
        const { first, last } = linesOf(node);
        for (let at = first; at <= last; at++) {
          const line = doc.line(at);
          const sign = QUOTE.exec(line.text);
          dress(at, "w-quote");
          if (sign) hide(line.from, line.from + sign[0].length);
        }
        break;
      }
      case "listItem": {
        const { first, last } = linesOf(node);
        const deep = above.filter((one) => one.type === "list").length;
        const quoted = above.some((one) => one.type === "blockquote");
        for (let at = first; at <= last; at++) {
          const line = doc.line(at);
          const blank = !line.text.trim();
          if (!blank) dress(at, "w-item", deep);
          if (at === first) {
            const lead = quoted ? (QUOTE.exec(line.text)?.[0].length ?? 0) : 0;
            const sign = LIST.exec(line.text.slice(lead));
            if (!sign) continue;
            const start = line.from + lead;
            const box = sign[4];
            hide(
              start,
              start + sign[0].length,
              Decoration.replace({
                widget: box
                  ? new Check(
                      /x/i.test(box),
                      start + sign[0].length - box.length,
                    )
                  : new Bullet(/\d/.test(sign[2]) ? sign[2] : "•"),
              }),
            );
          } else if (!quoted && !LIST.test(line.text)) {
            const space = /^[ \t]+/.exec(line.text);
            const inner = node.children.some(
              (one) =>
                one.type === "code" &&
                linesOf(one).first <= at &&
                linesOf(one).last >= at,
            );
            if (space && !blank && !inner)
              hide(line.from, line.from + space[0].length);
          }
        }
        break;
      }
      case "code": {
        const { first, last } = linesOf(node);
        const closed =
          last > first && /^\s*(`{3,}|~{3,})\s*$/.test(doc.line(last).text);
        for (let at = first; at <= last; at++) {
          dress(at, "w-code");
          if (at === first) dress(at, "w-code-first");
          if (at === last) dress(at, "w-code-last");
          if (at === first || (at === last && closed)) dress(at, "w-fence");
        }
        quiet.push({ from, to });
        break;
      }
      case "thematicBreak":
        if (!touched({ from, to }))
          hide(from, to, Decoration.replace({ widget: new Rule() }));
        break;
      case "image": {
        const size = SIZE.exec(text.slice(to, to + 40));
        const end = to + (size?.[0].length ?? 0);
        const alone = !doc
          .lineAt(from)
          .text.replace(PICTURES, "")
          .replace(/->|<-/g, "")
          .replace(/^[\s>]*(?:[-*+]|\d+[.)])?/, "")
          .trim();
        hide(
          from,
          end,
          Decoration.replace({
            widget: new Picture(
              {
                address: node.url,
                alone,
                alt: node.alt ?? "",
                size: size
                  ? `${size[1]}${size[2] === "vw" ? "%" : (size[2] ?? "px")}`
                  : "",
              },
              copies[node.url.replace(/#(left|right)$/i, "")],
              acts,
            ),
          }),
        );
        quiet.push({ from, to: end });
        break;
      }
      case "table": {
        const { first, last } = linesOf(node);
        const start = doc.line(first).from;
        const end = doc.line(last).to;
        if (touched({ from: start, to: end })) {
          for (let at = first; at <= last; at++) dress(at, "w-row");
        } else {
          const table = Decoration.replace({
            block: true,
            widget: new Table(text.slice(start, end)),
          });
          all.push(table.range(start, end));
          whole.push(table.range(start, end));
          quiet.push({ from: start, to: end });
        }
        break;
      }
    }
  });

  const inCode = codeLines(doc);
  const heard = (from: number, to: number) =>
    !quiet.some((one) => one.from < to && one.to > from);
  let told: string | undefined;
  for (let at = 1; at <= doc.lines; at++) {
    const line = doc.line(at);
    if (inCode.has(at)) continue;
    const sign = CALLOUT.exec(line.text);
    if (sign) {
      told = /^(warning|danger|caution|error)$/i.test(sign[2] ?? "")
        ? "w-warn"
        : "w-tell";
      dress(at, `w-callout w-callout-first ${told}`);
      hide(
        line.from,
        line.from + sign[0].length,
        Decoration.replace({ widget: new CalloutIcon(told === "w-warn") }),
      );
    } else if (told && /^(?: {4}|\t)/.test(line.text)) {
      dress(at, `w-callout ${told}`);
      const lead = line.text.startsWith("\t") ? 1 : 4;
      if (!LIST.test(line.text)) hide(line.from, line.from + lead);
    } else told = undefined;
    if (!line.text.trim()) dress(at, "w-blank");
    for (const [pattern, look] of RENTRY) {
      pattern.lastIndex = 0;
      for (
        let found = pattern.exec(line.text);
        found;
        found = pattern.exec(line.text)
      ) {
        const from = line.from + found.index;
        const to = from + found[0].length;
        const start = from + found[1].length;
        const end = to - found[4].length;
        if (!heard(from, start) || !heard(end, to)) continue;
        mark(start, end, look(found));
        const shown = touched({ from, to });
        if (shown) {
          mark(from, start, faint);
          mark(end, to, faint);
        } else {
          hide(from, start);
          hide(end, to);
        }
      }
    }
  }
  for (const [at, { classes, deep }] of styled)
    all.push(
      Decoration.line({
        attributes: deep ? { style: `--deep:${deep}` } : undefined,
        class: [...classes].join(" "),
      }).range(doc.line(at).from),
    );
  return {
    all: Decoration.set(all, true),
    whole: RangeSet.of(whole, true),
  };
}

export function looks(acts?: PictureActs): Extension {
  const field = StateField.define<Looks>({
    create: (state) => build(state, acts),
    update: (value, change) =>
      change.docChanged ||
      change.selection ||
      change.effects.some((one) => one.is(setFocus) || one.is(setCopies))
        ? build(change.state, acts)
        : value,
    provide: (from) => [
      EditorView.decorations.from(from, (one) => one.all),
      EditorView.atomicRanges.of(
        (view) => view.state.field(from, false)?.whole ?? RangeSet.empty,
      ),
    ],
  });
  return [
    focused,
    copying,
    field,
    EditorView.focusChangeEffect.of((_, on) => setFocus.of(on)),
  ];
}
