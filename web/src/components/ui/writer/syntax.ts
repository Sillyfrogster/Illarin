import type { EditorState, Text } from "@codemirror/state";
import type { Nodes, Root } from "mdast";
import { parseMarkdown } from "@/lib/rich-text";

export type Range = { from: number; to: number };
export type Mark = "strong" | "emphasis" | "delete" | "inlineCode" | "link";

const trees = new WeakMap<Text, Root>();

export function treeOf(doc: Text): Root {
  const kept = trees.get(doc);
  if (kept) return kept;
  const tree = parseMarkdown(doc.toString());
  trees.set(doc, tree);
  return tree;
}

export const rangeOf = (node: Nodes): Range => ({
  from: node.position?.start.offset ?? 0,
  to: node.position?.end.offset ?? 0,
});

export function each(
  node: Nodes,
  visit: (node: Nodes, above: Nodes[]) => void,
  above: Nodes[] = [],
) {
  visit(node, above);
  if ("children" in node)
    for (const child of node.children) each(child, visit, [...above, node]);
}

// the words between a mark's two ends
export function insideOf(node: Nodes, text: string): Range {
  const { from, to } = rangeOf(node);
  if (node.type === "inlineCode") {
    const ticks = /^`+/.exec(text.slice(from, to))?.[0].length ?? 1;
    return { from: from + ticks, to: to - ticks };
  }
  if ("children" in node && node.children.length) {
    const last = node.children[node.children.length - 1];
    return { from: rangeOf(node.children[0]).from, to: rangeOf(last).to };
  }
  return { from, to };
}

// the innermost one of a kind around the caret or the selected words
export function around(state: EditorState, type: Nodes["type"]) {
  const { from, to } = state.selection.main;
  let found: Nodes | undefined;
  each(treeOf(state.doc), (node) => {
    const range = rangeOf(node);
    if (node.type === type && range.from <= from && range.to >= to)
      found = node;
  });
  return found;
}

export const CALLOUT = /^!!!([ \t]*)(\w+)?[ \t]*/;
export const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(\[[ xX]\][ \t]+)?/;
export const QUOTE = /^[ \t]*(?:>[ \t]?)+/;
export const HEADING = /^[ \t]*(#{1,6})[ \t]+/;
export const CENTER = /^([ \t]*(?:#{1,6}[ \t]+)?)->[ \t]*/;
export const CENTER_END = /[ \t]*(<-|->)[ \t]*$/;

// lines inside a fenced block are code, whatever they look like
export function codeLines(doc: Text): Set<number> {
  const lines = new Set<number>();
  each(treeOf(doc), (node) => {
    if (node.type !== "code" || !node.position) return;
    const { end, start } = node.position;
    for (let at = start.line; at <= end.line; at++) lines.add(at);
  });
  return lines;
}
