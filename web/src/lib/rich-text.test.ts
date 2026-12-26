import { describe, expect, test } from "bun:test";
import { type RichBlock, type RichInline, readRichText } from "./rich-text";

function lines(blocks: RichBlock[]): string[] {
  return blocks.flatMap((block) => {
    if (block.kind === "quote" || block.kind === "callout") {
      return lines(block.children);
    }
    if (block.kind === "rule") return ["---"];
    if (block.kind === "clear") return [];
    if (block.kind === "list") return block.items.flatMap(lines);
    if (block.kind === "code") return [block.text];
    if (block.kind === "table") {
      return [...(block.head ? [block.head] : []), ...block.rows].map((row) =>
        row.map(words).join(" | "),
      );
    }
    return [words(block.children)];
  });
}

function words(children: RichInline[]): string {
  return children
    .map((child) => {
      if (child.kind === "text") return child.text;
      if (child.kind === "code") return child.text;
      if (child.kind === "break") return "\n";
      if (child.kind === "picture") return `[${child.alt}]`;
      return words(child.children);
    })
    .join("");
}

const RENTRY = `[TOC]
# -> %#ACBDEF% The Glass Harbor %% <-
-> ![Harbor at dusk](https://pictures.example/a.png){100%:200px} <-
-> first centered line <-
-> second centered line <-

!!! warning Read this first
    Turn on **vectors**.
    - one
    - two

==Lit== and !~red; under ~! and 100% of 50%.
!>the ending
![Side](https://pictures.example/b.png#left) beside

!;

Name | Mood
:---: | ---
Wren | calm \\n then cross
***
[![Badge](https://pictures.example/c.png)](https://elsewhere.example)`;

describe("page markdown", () => {
  test("a Rentry page keeps its words and pictures", () => {
    const { blocks } = readRichText(RENTRY);
    expect(lines(blocks)).toEqual([
      " The Glass Harbor ",
      "[Harbor at dusk]",
      "first centered line\nsecond centered line",
      "Turn on vectors.",
      "one",
      "two",
      "Lit and  under  and 100% of 50%.\nthe ending",
      "[Side]",
      " beside",
      "Name | Mood",
      "Wren | calm\nthen cross",
      "---",
      "[Badge]",
    ]);
  });

  test("a picture needs an allowed address", () => {
    for (const address of [
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "/v1/sign-out",
    ]) {
      const { blocks } = readRichText(`![her](${address})`);
      expect(JSON.stringify(blocks)).not.toContain("picture");
      expect(lines(blocks)).toEqual(["her"]);
    }
  });
});

describe("HTML shown as words", () => {
  test("scripts, styles and comments are removed", () => {
    const rich = readRichText(
      "<script>alert('hi')</script><style>body { color: red }</style><!-- note -->Words.",
    );
    expect(lines(rich.blocks)).toEqual(["Words."]);
    expect(rich.formattingRemoved).toBe(true);
  });

  test("tags written as code are kept", () => {
    const rich = readRichText(
      "- Use `<div>`\n  - ``` ``<b>`` ``` too\n\n    ```html\n    <p>\n    ```",
    );
    expect(JSON.stringify(rich.blocks)).toContain('"<div>"');
    expect(JSON.stringify(rich.blocks)).toContain('"``<b>``"');
    expect(JSON.stringify(rich.blocks)).toContain('"<p>"');
    expect(rich.blocks).toHaveLength(1);
    expect(rich.formattingRemoved).toBe(false);
  });

  test("event attributes are removed", () => {
    const rich = readRichText(
      '<img src="x" onerror="alert(1)">Still here.<a href="javascript:alert(1)">click</a>',
    );
    expect(JSON.stringify(rich.blocks)).not.toContain("onerror");
    expect(JSON.stringify(rich.blocks)).not.toContain("javascript");
    expect(lines(rich.blocks)).toEqual(["Still here.click"]);
    expect(rich.formattingRemoved).toBe(true);
  });

  test("unsafe links are removed", () => {
    for (const url of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "java&#9;script:alert&#40;1&#41;",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox",
      "//elsewhere.example",
    ]) {
      const rich = readRichText(`[click](${url})`);
      expect(rich.blocks).toEqual([
        { kind: "paragraph", children: [{ kind: "text", text: "click" }] },
      ]);
      expect(rich.formattingRemoved).toBe(true);
    }

    const bare = readRichText("<javascript:alert(1)>");
    expect(bare.blocks).toEqual([
      {
        kind: "paragraph",
        children: [{ kind: "text", text: "javascript:alert(1)" }],
      },
    ]);
    expect(bare.formattingRemoved).toBe(true);

    for (const url of [
      "https://illarin.com/a/1",
      "http://illarin.com",
      "mailto:her@example.com",
      "/browse",
    ]) {
      const rich = readRichText(`[click](${url})`);
      const [paragraph] = rich.blocks;
      if (paragraph.kind !== "paragraph") throw new Error("want a paragraph");
      expect(paragraph.children[0]).toEqual({
        kind: "link",
        href: url,
        children: [{ kind: "text", text: "click" }],
      });
    }
  });
});
