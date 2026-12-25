import { describe, expect, test } from "bun:test";
import type { EntryTableContent, PromptListContent } from "@/lib/api/query";
import { changed, contentOf, moved, nodesOf, without } from "./item-list";

const entry = (id: string, name: string, text = `About ${name}.`) => ({
  enabled: text !== "",
  id,
  keys: [name],
  name,
  order: 7,
  recursion: { prevent: true },
  text,
});
const book: EntryTableContent = {
  entries: [
    entry("a", "Harbor"),
    entry("h1", "--- People ---", ""),
    entry("b", "Ines"),
    entry("c", "Jory"),
    entry("h2", "--- Streets ---", ""),
    entry("d", "Copper Row"),
  ],
};
const prompt = (id: string, groupId?: string, marker?: string) => ({
  enabled: true,
  groupId,
  id,
  marker,
  text: marker ? "" : `Prompt ${id}`,
});
const preset: PromptListContent = {
  fragments: [
    prompt("p1"),
    prompt("p2", "voice"),
    prompt("p3", "voice"),
    prompt("p4", undefined, "chat_history"),
    prompt("p5", "genre"),
  ],
  groups: [
    { id: "voice", name: "Voice" },
    { id: "empty", name: "Nothing yet" },
    { id: "genre", name: "Genre" },
  ],
};

const ids = (content: object) =>
  "entries" in content
    ? (content as EntryTableContent).entries.map((one) => one.id)
    : (content as PromptListContent).fragments.map(
        (one) => `${one.id}:${one.groupId ?? ""}`,
      );

describe("a list that is edited", () => {
  test("comes back the same when nothing changed", () => {
    expect(contentOf(nodesOf(book), book)).toEqual(book);
    expect(contentOf(nodesOf(preset), preset)).toEqual(preset);
  });

  test("keeps every item when a whole section moves", () => {
    const next = contentOf(moved(nodesOf(book), "h1", "d"), book);
    expect(ids(next)).toEqual(["a", "h2", "d", "h1", "b", "c"]);
    const last = contentOf(moved(nodesOf(preset), "voice", "p5"), preset);
    expect(ids(last)).toEqual([
      "p1:",
      "p4:",
      "p5:genre",
      "p2:voice",
      "p3:voice",
    ]);
  });

  test("puts a prompt in the section it is dropped into", () => {
    const next = contentOf(moved(nodesOf(preset), "p1", "p5"), preset);
    expect(ids(next).at(-1)).toBe("p1:genre");
  });

  test("loses only the heading when a section is removed", () => {
    const next = contentOf(without(nodesOf(preset), "voice"), preset);
    expect(ids(next)).toEqual(["p1:", "p2:", "p3:", "p4:", "p5:genre"]);
  });
});

describe("lists whose items carry no id", () => {
  const theme = {
    assets: [{ data: "AA==", path: "assets/a.woff2" }],
    global: "body{}",
    stylesheets: [
      { css: ".a{}", enabled: true, name: "A" },
      { css: ".b{}", enabled: false, name: "B" },
    ],
  };

  test("a theme keeps its main stylesheet and files when a sheet moves", () => {
    const nodes = nodesOf(theme);
    expect(contentOf(nodes, theme)).toEqual(theme);
    const next = contentOf(moved(nodes, nodes[2].id, nodes[0].id), theme);
    expect(next).toEqual({
      ...theme,
      stylesheets: [theme.stylesheets[1], theme.stylesheets[0]],
    });
  });

  test("an item stays the same one while it is typed in", () => {
    const texts = { texts: [{ text: "Hello" }, { text: "Hello" }] };
    const nodes = nodesOf(texts);
    const typed = changed(nodes[1], { text: "Hello there" });
    const after = nodesOf(contentOf([nodes[0], typed], texts));
    expect(after.map((one) => one.id)).toEqual(nodes.map((one) => one.id));
    expect(contentOf(after, texts)).toEqual({
      texts: [{ text: "Hello" }, { text: "Hello there" }],
    });
  });
});
