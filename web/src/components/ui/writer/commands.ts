import {
  type ChangeSpec,
  EditorSelection,
  type EditorState,
  type Line,
  type StateCommand,
  type TransactionSpec,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  around,
  CALLOUT,
  CENTER,
  CENTER_END,
  codeLines,
  HEADING,
  insideOf,
  LIST,
  type Mark,
  QUOTE,
  rangeOf,
} from "./syntax";

const SIGNS: Record<Exclude<Mark, "link">, string> = {
  delete: "~~",
  emphasis: "_",
  inlineCode: "`",
  strong: "**",
};

export type Shape =
  | "heading"
  | "subheading"
  | "bullet"
  | "numbered"
  | "quote"
  | "center"
  | "callout";

const send = (view: EditorView, spec: TransactionSpec) => {
  view.dispatch(spec, { scrollIntoView: true, userEvent: "input" });
  view.focus();
  return true;
};

const linesIn = ({ doc, selection: { main } }: EditorState): Line[] => {
  const first = doc.lineAt(main.from).number;
  const last = doc.lineAt(main.to).number;
  return Array.from({ length: last - first + 1 }, (_, at) =>
    doc.line(first + at),
  );
};

export function toggleMark(
  view: EditorView,
  type: Exclude<Mark, "link">,
): boolean {
  const { state } = view;
  const { doc, selection } = state;
  const held = around(state, type);
  if (held) {
    const out = rangeOf(held);
    const inside = insideOf(held, doc.toString());
    return send(view, {
      changes: [
        { from: out.from, to: inside.from },
        { from: inside.to, to: out.to },
      ],
    });
  }
  const sign = SIGNS[type];
  const picked = selection.main.empty
    ? (state.wordAt(selection.main.head) ?? selection.main)
    : selection.main;
  if (picked.empty)
    return send(view, {
      changes: { from: picked.from, insert: sign + sign },
      selection: { anchor: picked.from + sign.length },
    });
  const changes = linesIn(state).flatMap((line): ChangeSpec[] => {
    const lead =
      LIST.exec(line.text)?.[0] ??
      HEADING.exec(line.text)?.[0] ??
      QUOTE.exec(line.text)?.[0] ??
      "";
    let from = Math.max(picked.from, line.from + lead.length);
    let to = Math.min(picked.to, line.to);
    while (from < to && /\s/.test(doc.sliceString(from, from + 1))) from += 1;
    while (to > from && /\s/.test(doc.sliceString(to - 1, to))) to -= 1;
    return from < to
      ? [
          { from, insert: sign },
          { from: to, insert: sign },
        ]
      : [];
  });
  const set = state.changes(changes);
  return send(view, {
    changes: set,
    selection: selection.main.empty
      ? { anchor: set.mapPos(selection.main.head, 1) }
      : { anchor: set.mapPos(picked.from, 1), head: set.mapPos(picked.to, -1) },
  });
}

export function shapesAt(state: EditorState): Set<Shape> {
  const line = state.doc.lineAt(state.selection.main.head);
  const { text } = line;
  const found = new Set<Shape>();
  if (codeLines(state.doc).has(line.number)) return found;
  const heading = around(state, "heading");
  if (heading?.type === "heading")
    found.add(heading.depth > 2 ? "subheading" : "heading");
  const list = LIST.exec(text);
  if (list) found.add(/\d/.test(list[2]) ? "numbered" : "bullet");
  if (QUOTE.test(text)) found.add("quote");
  if (CENTER.test(text) && CENTER_END.exec(text)?.[1] === "<-")
    found.add("center");
  if (calloutStart(state, line)) found.add("callout");
  return found;
}

function calloutStart({ doc }: EditorState, line: Line): Line | undefined {
  for (let at = line.number; at > 0; at--) {
    const one = doc.line(at);
    if (CALLOUT.test(one.text)) return one;
    if (!/^(?: {4}|\t)/.test(one.text)) return;
  }
}

const plain = (text: string) =>
  text.replace(HEADING, "").replace(LIST, "$1").replace(QUOTE, "");

export function toggleShape(view: EditorView, shape: Shape) {
  const { state } = view;
  const on = shapesAt(state).has(shape);
  const lines = linesIn(state);
  const several = lines.length > 1;
  if (shape === "callout") return toggleCallout(view, on);
  let number = 0;
  const changes = lines.flatMap((line): ChangeSpec[] => {
    if (several && !line.text.trim()) return [];
    let next: string;
    if (shape === "center") {
      const bare = line.text.replace(CENTER, "$1");
      const words = bare === line.text ? bare : bare.replace(CENTER_END, "");
      const sign = HEADING.exec(words)?.[0] ?? "";
      next = on ? words : `${sign}-> ${words.slice(sign.length)} <-`;
    } else {
      const words = plain(line.text);
      number += 1;
      const signs: Record<typeof shape, string> = {
        bullet: "- ",
        heading: "## ",
        numbered: `${number}. `,
        quote: "> ",
        subheading: "### ",
      };
      const space = /^\s*/.exec(words)?.[0] ?? "";
      next = on ? words : space + signs[shape] + words.slice(space.length);
    }
    return [between(line, next)];
  });
  const set = state.changes(changes);
  const { anchor, head } = state.selection.main;
  const near = shape === "center" && !on ? -1 : 1;
  let to = set.mapPos(head, near);
  if (shape === "center" && !on && !several && !lines[0].text.trim())
    to = lines[0].from + 3;
  send(view, {
    changes: set,
    selection: {
      anchor: anchor === head ? to : set.mapPos(anchor, 1),
      head: to,
    },
  });
}

// changes only what differs, so the caret keeps its place among the words
function between(line: Line, next: string): ChangeSpec {
  const { from, text } = line;
  let start = 0;
  while (
    start < text.length &&
    start < next.length &&
    text[start] === next[start]
  )
    start += 1;
  let end = 0;
  while (
    end < text.length - start &&
    end < next.length - start &&
    text[text.length - 1 - end] === next[next.length - 1 - end]
  )
    end += 1;
  const middle = text.slice(start, text.length - end);
  const inner = next.slice(start, next.length - end);
  const at = middle ? inner.indexOf(middle) : -1;
  if (at > 0)
    return [
      { from: from + start, insert: inner.slice(0, at) },
      {
        from: from + text.length - end,
        insert: inner.slice(at + middle.length),
      },
    ];
  return {
    from: from + start,
    insert: inner,
    to: from + text.length - end,
  };
}

function toggleCallout(view: EditorView, on: boolean) {
  const { state } = view;
  const { doc } = state;
  const lines = linesIn(state);
  if (on) {
    const start = calloutStart(state, lines[0]);
    if (!start) return;
    const changes: ChangeSpec[] = [
      {
        from: start.from,
        to: start.from + (CALLOUT.exec(start.text)?.[0].length ?? 0),
      },
    ];
    for (let at = start.number + 1; at <= doc.lines; at++) {
      const line = doc.line(at);
      const lead = /^(?: {4}|\t)/.exec(line.text);
      if (!lead) break;
      changes.push({ from: line.from, to: line.from + lead[0].length });
    }
    return send(view, { changes });
  }
  const words = lines.map((line) => line.text);
  const empty = words.every((one) => !one.trim());
  const body = empty ? "    " : words.map((one) => `    ${one}`).join("\n");
  const from = lines[0].from;
  const to = lines[lines.length - 1].to;
  const insert = `!!! note\n${body}`;
  send(view, {
    changes: { from, insert, to },
    selection: { anchor: from + insert.length },
  });
}

// puts something on lines of its own, with room around it
export function insertBlock(view: EditorView, block: string, caret?: number) {
  const { doc, selection } = view.state;
  const line = doc.lineAt(selection.main.to);
  const blank = !line.text.trim();
  const from = blank ? line.from : line.to;
  const above = line.number > 1 ? doc.line(line.number - 1).text.trim() : "";
  const before = blank ? (above ? "\n" : "") : "\n\n";
  const below =
    line.number < doc.lines ? doc.line(line.number + 1).text.trim() : "";
  const after = line.number === doc.lines ? "\n\n" : below ? "\n" : "";
  const start = from + before.length;
  send(view, {
    changes: { from, insert: before + block + after, to: line.to },
    selection: {
      anchor: start + (caret ?? block.length + Math.min(1, after.length)),
    },
  });
}

export function setLink(view: EditorView, address: string) {
  const { state } = view;
  const held = around(state, "link");
  const text = state.doc.toString();
  if (held) {
    const { from, to } = rangeOf(held);
    const inside = insideOf(held, text);
    const words = text.slice(inside.from, inside.to);
    const insert = address ? `[${words}](${address})` : words;
    return send(view, {
      changes: { from, insert, to },
      selection: { anchor: from + insert.length },
    });
  }
  if (!address) return view.focus();
  const { main } = state.selection;
  const picked = main.empty ? (state.wordAt(main.head) ?? main) : main;
  const words = text.slice(picked.from, picked.to) || address;
  const insert = `[${words}](${address})`;
  send(view, {
    changes: { from: picked.from, insert, to: picked.to },
    selection: { anchor: picked.from + insert.length },
  });
}

// a new line in a list, a quote or a callout carries on, and an empty one ends it
export const nextLine: StateCommand = ({ dispatch, state }) => {
  const { main } = state.selection;
  if (state.selection.ranges.length > 1) return false;
  const line = state.doc.lineAt(main.from);
  if (codeLines(state.doc).has(line.number)) return false;
  const list = LIST.exec(line.text);
  const quote = QUOTE.exec(line.text);
  const callout = calloutStart(state, line);
  let sign = "";
  if (list) {
    const count = Number.parseInt(list[2], 10);
    const next = Number.isNaN(count)
      ? list[2]
      : `${count + 1}${list[2].slice(-1)}`;
    sign = `${list[1]}${next} ${list[4] ? "[ ] " : ""}`;
  } else if (quote) sign = quote[0];
  else if (callout) sign = "    ";
  else return false;
  const lead =
    list?.[0] ?? quote?.[0] ?? (CALLOUT.test(line.text) ? "" : "    ");
  if (main.from < line.from + lead.length) return false;
  if (line.text.trim() === lead.trim() && !CALLOUT.test(line.text)) {
    const kept =
      list && callout && callout.number !== line.number ? "    " : "";
    const empty = kept === line.text ? "" : kept;
    dispatch(
      state.update({
        changes: { from: line.from, insert: empty, to: line.to },
        scrollIntoView: true,
        selection: { anchor: line.from + empty.length },
        userEvent: "input",
      }),
    );
    return true;
  }
  dispatch(
    state.update(
      state.changeByRange(({ from, to }) => ({
        changes: { from, insert: `\n${sign}`, to },
        range: EditorSelection.cursor(from + 1 + sign.length),
      })),
      { scrollIntoView: true, userEvent: "input" },
    ),
  );
  return true;
};

// the signs in front of a line are not on show, so Backspace beside them takes the look away
export const dropShape: StateCommand = ({ dispatch, state }) => {
  const { main } = state.selection;
  if (!main.empty) return false;
  const line = state.doc.lineAt(main.head);
  if (codeLines(state.doc).has(line.number)) return false;
  const before = main.head - line.from;
  const list = LIST.exec(line.text);
  if (list && before === list[0].length && list[1].length >= 4)
    return nest(-1)({ dispatch, state });
  const center = CENTER.exec(line.text);
  const end = CENTER_END.exec(line.text);
  if (center && end && before === center[0].length) {
    dispatch(
      state.update({
        changes: [
          {
            from: line.from + center[1].length,
            to: line.from + center[0].length,
          },
          { from: line.from + end.index, to: line.to },
        ],
        userEvent: "delete",
      }),
    );
    return true;
  }
  const signs = [
    list,
    HEADING.exec(line.text),
    QUOTE.exec(line.text),
    CALLOUT.exec(line.text),
    calloutStart(state, line) ? /^(?: {4}|\t)/.exec(line.text) : null,
  ];
  const sign = signs.find((one) => one && one[0].length === before);
  if (!sign || !before) return false;
  dispatch(
    state.update({
      changes: { from: line.from, to: main.head },
      userEvent: "delete",
    }),
  );
  return true;
};

export const nest =
  (by: 1 | -1): StateCommand =>
  ({ dispatch, state }) => {
    const lines = linesIn(state).filter((line) => LIST.test(line.text));
    if (!lines.length) return false;
    const changes = lines.flatMap((line): ChangeSpec[] => {
      if (by > 0) return [{ from: line.from, insert: "    " }];
      const lead = /^(?: {1,4}|\t)/.exec(line.text);
      return lead ? [{ from: line.from, to: line.from + lead[0].length }] : [];
    });
    dispatch(state.update({ changes, userEvent: "input.indent" }));
    return true;
  };
