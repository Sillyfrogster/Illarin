import type { CreatorStats, StatVersion } from "@/lib/api/shapes";

const DAY = 86_400_000;

export const RANGES = { "30": 30, "90": 90, "364": 364 } as const;
export type Range = keyof typeof RANGES;

export type Bar = {
  downloads: number;
  follows: number;
  from: number;
  to: number;
  versions: StatVersion[];
};

const dayOf = (day: string) => Math.round(Date.parse(day) / DAY);

// a bar is a day, or a week over a year; before is what the range just earlier came to
export function barsOf(stats: CreatorStats, range: Range, work: string) {
  const days = RANGES[range];
  const wide = days > 90 ? 7 : 1;
  const last = dayOf(stats.until);
  const first = last - days + 1;
  const bars: Bar[] = Array.from({ length: days / wide }, (_, index) => ({
    downloads: 0,
    follows: 0,
    from: (first + index * wide) * DAY,
    to: (first + (index + 1) * wide - 1) * DAY,
    versions: [],
  }));
  const before = { downloads: 0, follows: 0 };
  for (const one of stats.days) {
    if (work && one.workId !== work) continue;
    const at = Math.floor((dayOf(one.day) - first) / wide);
    const into = at >= 0 ? bars[at] : at >= -bars.length ? before : null;
    if (!into) continue;
    into.downloads += one.downloads;
    into.follows += one.follows;
  }
  for (const one of stats.versions) {
    if (work && one.workId !== work) continue;
    bars[Math.floor((dayOf(one.day) - first) / wide)]?.versions.push(one);
  }
  return { bars, before };
}

// the highest line is never below the tallest bar
export function gridOf(most: number): number[] {
  if (most <= 1) return [1];
  const rough = most / 2;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    1,
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
      .map((one) => one * size)
      .find((one) => one >= rough && Number.isInteger(one)) ?? 10 * size,
  );
  return [step, step * 2];
}
