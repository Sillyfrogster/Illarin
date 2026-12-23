import { expect, test } from "bun:test";
import { countWords, toggleFeatured } from "./profile-portfolio";

test("pinning adds to the end, unpinning removes, and a full row refuses a fifth", () => {
  expect(toggleFeatured([], "a")).toEqual(["a"]);
  expect(toggleFeatured(["a", "b"], "a")).toEqual(["b"]);
  expect(toggleFeatured(["a", "b", "c", "d"], "e")).toEqual([
    "a",
    "b",
    "c",
    "d",
  ]);
  expect(toggleFeatured(["a", "b", "c", "d"], "b")).toEqual(["a", "c", "d"]);
});

test("counts read as words with the right plural", () => {
  expect(countWords(1, 0)).toBe("1 work · 0 followers");
  expect(countWords(108, 842)).toBe("108 works · 842 followers");
  expect(countWords(2, 1)).toBe("2 works · 1 follower");
});
