import { expect, test } from "bun:test";
import type { PublicPost } from "@/lib/api/query";
import { postStructuredData } from "./blog-metadata";

const POST: PublicPost = {
  id: "8ec131f9-96c4-437c-9cae-4db8ed28cc65",
  slug: "first-post",
  originalSlug: "first-post",
  title: "Illarin keeps its own writing",
  summary: "Where announcements, releases and articles live now.",
  category: {
    id: "9d3f1c00-0000-4000-8000-000000000013",
    slug: "article",
    label: "Article",
    position: 2,
    retired: false,
  },
  body: { version: 2, content: [] },
  media: [],
  related: [],
  byline: {
    handle: "wren",
    displayName: "Wren Ashdown",
    contactEmail: "",
    historical: false,
  },
  publishedAt: "2026-08-29T10:33:48Z",
};

test("a title cannot close the script the article data is written in", () => {
  const attacked = postStructuredData({
    ...POST,
    title: "</script><script>alert(1)</script>",
  });
  expect(attacked).not.toContain("<");
  expect(attacked).not.toContain(">");
  expect(attacked).not.toContain("&");
  expect(JSON.parse(attacked).headline).toBe(
    "</script><script>alert(1)</script>",
  );
});
