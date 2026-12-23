import { describe, expect, test } from "bun:test";
import { buildBrowseHref, readBrowseFilters, toggleTag } from "./browse-url";

describe("browse URL state", () => {
  test("a link to a filtered list opens the same list", () => {
    const filters = {
      type: "character" as const,
      q: "  moon & stars  ",
      tag: ["original character", "fantasy"],
      sort: "downloads" as const,
    };
    const url = new URL(buildBrowseHref(filters), "https://illarin.test");

    expect(
      readBrowseFilters({
        type: url.searchParams.get("type") ?? undefined,
        q: url.searchParams.get("q") ?? undefined,
        tag: url.searchParams.getAll("tag"),
        sort: url.searchParams.get("sort") ?? undefined,
      }),
    ).toEqual(filters);
  });

  test("keeps creator profile filters on the creator profile", () => {
    expect(
      buildBrowseHref({ type: "lorebook", q: "moonlit" }, "/@verified.creator"),
    ).toBe("/@verified.creator?type=lorebook&q=moonlit");
  });

  test("still reads the type from links that say kind", () => {
    expect(readBrowseFilters({ kind: "lorebook" }).type).toBe("lorebook");
  });

  test("newest is only written down when a search would order by match", () => {
    expect(buildBrowseHref({ sort: "recent" })).toBe("/browse");
    expect(buildBrowseHref({ q: "moon", sort: "recent" })).toBe(
      "/browse?q=moon&sort=recent",
    );
  });

  test("choosing a tag twice takes it away again", () => {
    const chosen = toggleTag({ q: "moon" }, "fantasy");
    expect(chosen.tag).toEqual(["fantasy"]);
    expect(toggleTag(chosen, "fantasy")).toEqual({ q: "moon" });
  });
});
