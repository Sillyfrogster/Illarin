"use client";

import Link from "next/link";
import type { BrowseType } from "@/lib/api/query";
import type { Report } from "@/lib/api/staff";
import { cn, focusRing } from "@/lib/cn";
import { count, reportDate, SERIES } from "@/lib/report";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { Metrics, ReportChart, useReport } from "./metrics";
import { Panel, Table, Thumb, Waiting } from "./parts";

export function ActivityPage() {
  const chosen = useReport();
  const { data: report, error, refetch } = chosen.query;
  if (!report) return <Waiting error={error} retry={refetch} />;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-0 md:p-4 md:pt-0">
      <Metrics chosen={chosen} report={report} />
      <div className="mt-3 grid">
        <ReportChart chosen={chosen} report={report} />
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <TopWorks report={report} />
        <EveryDay report={report} />
      </div>
    </div>
  );
}

function TopWorks({ report }: { report: Report }) {
  return (
    <Panel title="Most downloaded">
      <div className="staff-list">
        <Table
          columns={[
            {
              cell: (one) => (
                <Link
                  className="flex min-w-0 items-center gap-3"
                  href={workHref(one.id, one.name)}
                  target="_blank"
                >
                  <Thumb cover={one.cover} type={one.type as BrowseType} />
                  <span className="min-w-0">
                    <span className="block max-w-56 truncate max-sm:max-w-40 leading-snug font-medium text-ink">
                      {one.name}
                    </span>
                    <span className="block text-meta leading-snug text-mute">
                      {TYPE_LABELS[one.type as BrowseType]}
                      {one.creator ? ` by ${one.creator}` : null}
                    </span>
                  </span>
                </Link>
              ),
              key: "work",
              label: "Work",
              sort: (one) => one.name.toLowerCase(),
            },
            {
              cell: (one) => count.format(one.downloads),
              className: "num",
              key: "downloads",
              label: "Downloads",
              sort: (one) => one.downloads,
            },
            {
              cell: (one) => {
                const change = one.downloads - one.before;
                return (
                  <span
                    className={change < 0 ? "text-[var(--rose)]" : "text-mute"}
                  >
                    {change > 0 ? "+" : change < 0 ? "−" : null}
                    {count.format(Math.abs(change))}
                  </span>
                );
              },
              className: "num mid",
              key: "change",
              label: "Change",
              sort: (one) => one.downloads - one.before,
            },
          ]}
          empty="Nothing was downloaded."
          idOf={(one) => one.id}
          label="Most downloaded works"
          nameOf={(one) => one.name}
          rows={report.topWorks}
        />
      </div>
    </Panel>
  );
}

function EveryDay({ report }: { report: Report }) {
  return (
    <Panel title="Day by day">
      <section
        aria-label="Day by day"
        className={cn("staff-list max-h-[28rem] overflow-y-auto", focusRing)}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The arrow keys scroll it only once it has focus.
        tabIndex={0}
      >
        <Table
          columns={[
            {
              cell: (one) => (
                <span className="whitespace-nowrap">
                  {one.day === report.through
                    ? "Today"
                    : reportDate(one.day, true)}
                </span>
              ),
              key: "day",
              label: "Day",
            },
            ...SERIES.map(({ id, name }, at) => ({
              cell: (one: Report["days"][number]) => count.format(one[id]),
              className: at > 2 ? "num mid" : "num",
              key: id,
              label: name,
            })),
          ]}
          empty="No days yet."
          idOf={(one) => one.day}
          label="Every day in the range"
          nameOf={(one) => one.day}
          rows={report.days.toReversed()}
        />
      </section>
    </Panel>
  );
}
