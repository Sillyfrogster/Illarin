import { expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { Callout } from "./callout-node";
import { markdownPaste } from "./markdown-paste";
import { fromEditor } from "./tiptap-document";

const schema = getSchema([
  StarterKit.configure({ heading: { levels: [2, 3, 4] }, hardBreak: false }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
  Callout,
]);

test("tasks, tables, callouts and fenced code keep their structure", () => {
  const slice = markdownPaste(
    "- [x] Done\n- [ ] Waiting\n\n| Name |\n| --- |\n| Value |\n\n> [!TIP]\n> Helpful\n\n```javascript\nconst value = '**literal**';\n```",
    schema,
  );
  const body = fromEditor({ content: slice?.content.toJSON() });
  expect(body.content.map((block) => block.type)).toEqual([
    "taskList",
    "table",
    "callout",
    "codeBlock",
  ]);
  expect(body.content[0]).toMatchObject({
    content: [{ done: true }, { done: false }],
  });
  expect(body.content[1]).toMatchObject({
    content: [
      { content: [{ heading: true }] },
      { content: [{ content: [{ content: [{ text: "Value" }] }] }] },
    ],
  });
  expect(body.content[2]).toMatchObject({
    kind: "tip",
    content: [{ content: [{ text: "Helpful" }] }],
  });
  expect(body.content[3]).toEqual({
    type: "codeBlock",
    language: "javascript",
    source: "const value = '**literal**';",
  });
});

test("unsupported content falls back to the original paste without losing words", () => {
  for (const source of [
    "## Heading\n\n![Picture](https://example.com/image.png)",
    "**Keep** <script>literal</script>",
    "[Unsafe](javascript:alert(1))",
    "# Unsupported heading",
    "```unsupported\nsource\n```",
  ]) {
    expect(markdownPaste(source, schema)).toBeNull();
  }
});

test("ordinary text uses the editor's normal paste behavior", () => {
  expect(
    markdownPaste("First line\nSecond line\n\nAnother paragraph", schema),
  ).toBeNull();
  expect(markdownPaste("", schema)).toBeNull();
});
