import { describe, expect, test } from "bun:test";
import { type RichBlock, type RichInline, readRichText } from "./rich-text";

function lines(blocks: RichBlock[]): string[] {
  return blocks.flatMap((block) => {
    if (block.kind === "quote" || block.kind === "callout") {
      return lines(block.children);
    }
    if (block.kind === "rule") return ["---"];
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
      return words(child.children);
    })
    .join("");
}

describe("page markdown", () => {
  test("nothing beyond the supported set survives as formatting", () => {
    const image = readRichText("![a portrait of her](https://elsewhere/x.png)");
    expect(lines(image.blocks)).toEqual(["a portrait of her"]);
    expect(image.formattingRemoved).toBe(true);
  });
});

describe("HTML shown as words", () => {
  test("a script, a stylesheet and a comment leave nothing behind", () => {
    const rich = readRichText(
      "<script>alert('hi')</script><style>body { color: red }</style><!-- note -->Words.",
    );
    expect(lines(rich.blocks)).toEqual(["Words."]);
    expect(rich.formattingRemoved).toBe(true);
  });

  test("an event attribute leaves no trace of itself", () => {
    const rich = readRichText(
      '<img src="x" onerror="alert(1)">Still here.<a href="javascript:alert(1)">click</a>',
    );
    expect(JSON.stringify(rich.blocks)).not.toContain("onerror");
    expect(JSON.stringify(rich.blocks)).not.toContain("javascript");
    expect(lines(rich.blocks)).toEqual(["Still here.click"]);
    expect(rich.formattingRemoved).toBe(true);
  });

  test("a link only survives with a scheme a page can follow", () => {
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
