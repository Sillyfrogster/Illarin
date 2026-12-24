import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { PostMedia } from "@/lib/api/query";
import { OriginsProvider } from "@/lib/origins";
import type { PostBlock, PostBody } from "@/lib/post-body";
import { POST_BODY_VERSION } from "@/lib/post-body";
import { ArticleBody } from "./ArticleBody";

const PLACED = "6f2c1b40-9d38-4a7e-b512-0c8e37a41d59";
const SECOND = "1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9";

const HELD: PostMedia[] = [PLACED, SECOND].map((id) => ({
  id,
  postId: "b8d0f1a2-3c45-4e67-89ab-cdef01234567",
  purpose: "body",
  url: `/media/${id}/detail/1`,
  thumbUrl: `/media/${id}/grid/1`,
  width: 1200,
  height: 600,
}));

function render(...content: PostBlock[]): string {
  const body: PostBody = { version: POST_BODY_VERSION, content };
  return renderToStaticMarkup(
    <OriginsProvider site="https://illarin.test">
      <ArticleBody body={body} media={HELD} />
    </OriginsProvider>,
  );
}

test("authored text never becomes markup", () => {
  const html = render(
    {
      type: "paragraph",
      content: [{ type: "text", text: '<script>alert("x")</script>' }],
    },
    {
      type: "codeBlock",
      language: "html",
      source: "<img onerror=alert(1)>",
    },
  );
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("onerror=alert");
  expect(html).toContain("&lt;script&gt;");
});

test("an address outside the safe schemes never becomes a link", () => {
  const html = render({
    type: "paragraph",
    content: [
      {
        type: "text",
        text: "Run it",
        marks: [{ type: "link", href: "javascript:alert(1)" }],
      },
    ],
  });
  expect(html).toContain("Run it");
  expect(html).not.toContain("<a");
  expect(html).not.toContain("javascript:");
});
