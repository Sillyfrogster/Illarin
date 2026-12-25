import { describe, expect, test } from "bun:test";
import type { Post, PostMedia } from "@/lib/api/query";
import { draftFromPost, mergedMedia } from "./post-writing";

function post(shape: Partial<Post>): Post {
  return {
    id: "post-1",
    status: "draft",
    title: "A title",
    summary: "",
    slug: "a-title",
    category: { id: "cat-1", label: "News", slug: "news" },
    body: "Words",
    media: [],
    formerAddresses: [],
    version: 3,
    author: { handle: "writer" },
    createdAt: "2026-09-01T09:00:00Z",
    updatedAt: "2026-09-01T09:00:00Z",
    ...shape,
  } as Post;
}

describe("draftFromPost", () => {
  test("carries the writable fields and leaves the rest behind", () => {
    const source = post({
      summary: "A summary",
      header: { mediaId: "m1", alt: "A picture" },
      linkCardMediaId: "m2",
    } as Partial<Post>);
    expect(draftFromPost(source)).toEqual({
      categoryId: "cat-1",
      title: "A title",
      summary: "A summary",
      slug: "",
      body: "Words",
      header: { mediaId: "m1", alt: "A picture", caption: "" },
      linkCardMediaId: "m2",
    });
  });
});

test("an address chosen by hand stays, and one from the title follows it", () => {
  const slugOf = (shape: Partial<Post>) => draftFromPost(post(shape)).slug;
  expect(slugOf({ slug: "a-title-2" })).toBe("");
  expect(slugOf({ slug: "something-else" })).toBe("something-else");
  expect(slugOf({ publishedAt: "2026-09-02T09:00:00Z" })).toBe("a-title");
});

describe("mergedMedia", () => {
  function media(id: string): PostMedia {
    return {
      id,
      url: `/${id}`,
      thumbUrl: `/${id}-t`,
      width: 2,
      height: 1,
    } as PostMedia;
  }

  test("keeps an upload the saved copy has not caught up with", () => {
    expect(
      mergedMedia([media("a"), media("b")], [media("a")]).map((one) => one.id),
    ).toEqual(["a", "b"]);
  });
});
