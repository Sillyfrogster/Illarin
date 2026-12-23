import { expect, test } from "bun:test";
import type { CreatorStats } from "@/lib/api/shapes";
import { barsOf, gridOf } from "./creator-stats";

const stats: CreatorStats = {
  since: "2025-12-24",
  until: "2026-12-23",
  days: [
    { day: "2026-11-23", workId: "a", downloads: 9, follows: 1 },
    { day: "2026-11-24", workId: "a", downloads: 4, follows: 0 },
    { day: "2026-12-23", workId: "a", downloads: 3, follows: 0 },
    { day: "2026-12-23", workId: "b", downloads: 5, follows: 2 },
    { day: "2026-12-23", workId: null, downloads: 0, follows: 1 },
  ],
  versions: [
    { day: "2026-12-23", workId: "b", name: "B", number: 2, initial: false },
  ],
};

test("a day lands on its own bar, and the day before the range counts as earlier", () => {
  const { bars, before } = barsOf(stats, "30", "");
  expect(bars).toHaveLength(30);
  expect(bars[0].downloads).toBe(4);
  expect(bars[29]).toMatchObject({ downloads: 8, follows: 3 });
  expect(bars[29].versions).toHaveLength(1);
  expect(before).toEqual({ downloads: 9, follows: 1 });
});

test("choosing one work leaves out the others and follows of the creator", () => {
  const { bars } = barsOf(stats, "30", "a");
  expect(bars[29]).toMatchObject({ downloads: 3, follows: 0, versions: [] });
});

test("a year is drawn in weeks that end today", () => {
  const { bars } = barsOf(stats, "364", "");
  expect(bars).toHaveLength(52);
  expect(bars[51].downloads).toBe(8);
  expect(bars.reduce((sum, one) => sum + one.downloads, 0)).toBe(21);
});

test("grid lines are whole numbers and reach above the tallest bar", () => {
  for (const most of [0, 1, 2, 3, 7, 12, 48, 130, 999, 4210]) {
    const lines = gridOf(most);
    expect(lines.every(Number.isInteger)).toBe(true);
    expect(lines[lines.length - 1]).toBeGreaterThanOrEqual(most);
  }
});
