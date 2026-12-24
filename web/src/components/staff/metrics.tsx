"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { type Report, readReport } from "@/lib/api/staff";
import { cn, focusRing } from "@/lib/cn";
import { changeOf, count, SERIES, type SeriesId, seriesOf } from "@/lib/report";
import { DayChart, Spark } from "./charts";
import { Filters, Panel } from "./parts";

const RANGES = [
  { label: "7 days", value: "7" },
  { label: "30 days", value: "30" },
  { label: "90 days", value: "90" },
] as const;

export function useReport() {
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("30");
  const [series, setSeries] = useState<SeriesId>("visits");
  const query = useQuery({
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => readReport(Number(range), signal),
    queryKey: ["staff", "report", range],
  });
  return { query, range, series, setRange, setSeries };
}

type Chosen = ReturnType<typeof useReport>;

export function Metrics({
  chosen: { series, setSeries },
  first,
  report,
}: {
  chosen: Chosen;
  first?: ReactNode;
  report: Report;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 max-xl:[&>:first-child]:col-span-2 xl:grid-cols-5">
      {first}
      {(first ? SERIES.slice(0, 4) : SERIES).map(({ id, name }) => {
        const { total, totalBefore, values } = seriesOf(report, id);
        return (
          <button
            aria-pressed={id === series}
            className={cn(
              "flex min-w-0 items-end justify-between gap-3 rounded-art bg-plane px-4 py-3.5 text-left transition-colors duration-80 hover:bg-fill",
              focusRing,
              id === series &&
                "bg-fill shadow-[inset_0_0_0_1px_var(--v-accent)]",
            )}
            key={id}
            onClick={() => setSeries(id)}
            type="button"
          >
            <span className="min-w-0">
              <span className="block truncate text-meta font-medium text-mute">
                {name}
              </span>
              <span className="mt-0.5 block text-name-m font-semibold tracking-[-0.03em] text-ink">
                {count.format(total)}
              </span>
              <span
                className={cn(
                  "block text-meta",
                  total < totalBefore ? "text-[var(--rose)]" : "text-mute",
                )}
              >
                {changeOf(total, totalBefore)}
              </span>
            </span>
            <Spark
              className="mb-1 max-2xl:w-16 max-sm:hidden"
              tone={id === series ? "var(--v-accent)" : "var(--v-mute)"}
              values={values}
            />
          </button>
        );
      })}
    </div>
  );
}

export function ReportChart({
  chosen: { range, series, setRange },
  report,
}: {
  chosen: Chosen;
  report: Report;
}) {
  const { before, values } = seriesOf(report, series);
  const name = SERIES.find((one) => one.id === series)?.name ?? "";
  return (
    <Panel
      action={
        <Filters
          label="How far back"
          onChoose={setRange}
          options={RANGES}
          value={range}
        />
      }
      title={name}
    >
      <div className="flex min-h-80 flex-1 flex-col px-4 pt-3 pb-4">
        <DayChart
          before={before}
          days={report.days.map((one) => one.day)}
          key={`${series}-${report.days.length}`}
          name={name}
          values={values}
        />
      </div>
    </Panel>
  );
}
