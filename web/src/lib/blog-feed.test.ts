import { expect, test } from "bun:test";
import type { PostSummary } from "@/lib/api/query";
import { BLOG_SCOPE, blogFeed } from "@/lib/blog-feed";

const POST: PostSummary = {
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
  byline: {
    handle: "wren",
    displayName: "Wren Ashdown",
    contactEmail: "",
    historical: false,
  },
  publishedAt: "2026-08-29T10:33:48Z",
  pictureAlt: "",
  works: [],
};

test("text that would break the document is escaped", () => {
  expect(
    blogFeed(BLOG_SCOPE, [{ ...POST, title: 'Tags, "quotes" & <angles>' }]),
  ).toContain("<title>Tags, &quot;quotes&quot; &amp; &lt;angles&gt;</title>");
});
