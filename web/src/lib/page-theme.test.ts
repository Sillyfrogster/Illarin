import { expect, test } from "bun:test";
import { FIRST, readKept } from "./page-theme";

test("settings the page no longer has fall back to the usual ones", () => {
  const kept = readKept(
    JSON.stringify({
      name: "storybook",
      layout: "half",
      size: 60,
      style: { font: "gone", corners: "square" },
      added: null,
    }),
  );
  expect(kept.layout).toBe(FIRST.layout);
  expect(kept.size).toBe(60);
  expect(kept.added).toEqual([]);
  expect(kept.style.font).toBe(FIRST.style.font);
  expect(kept.style.corners).toBe("square");
  expect(kept.style.tiled).toBe(false);
  for (const broken of ["not json", "[]", "7", "null", ""])
    expect(readKept(broken)).toEqual({ ...FIRST });
});
