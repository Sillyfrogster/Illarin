import type { Report, ReportDay } from "./api/staff";

export type SeriesId = keyof Omit<ReportDay, "day">;

export const SERIES: { id: SeriesId; name: string }[] = [
  { id: "visits", name: "Visits" },
  { id: "downloads", name: "Downloads" },
  { id: "sends", name: "Deliveries" },
  { id: "signUps", name: "New accounts" },
  { id: "publishes", name: "Published" },
];

export function seriesOf(report: Report, id: SeriesId) {
  const values = report.days.map((day) => day[id]);
  const before = report.before.map((day) => day[id]);
  const sum = (list: number[]) => list.reduce((all, one) => all + one, 0);
  return { before, total: sum(values), totalBefore: sum(before), values };
}

export function changeOf(total: number, before: number): string {
  if (total === before) return "No change";
  if (!before) return "None before";
  const percent = Math.round((total / before - 1) * 100);
  return `${percent < 0 ? "Down" : "Up"} ${count.format(Math.abs(percent))}%`;
}

/** A report day as a person reads it, on the UTC day the totals were counted in. */
export function reportDate(day: string, weekday = false): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...(weekday ? { weekday: "short" } : {}),
  });
}

export const count = new Intl.NumberFormat("en-US");
