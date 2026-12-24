"use client";

import { useQuery } from "@tanstack/react-query";
import { readRecord } from "@/lib/api/staff";
import { Metrics, ReportChart, useReport } from "./metrics";
import { Panel, PanelLink, Past, Waiting } from "./parts";

export function Overview() {
  const chosen = useReport();
  const { data: report, error, refetch } = chosen.query;
  const latest = useQuery({
    queryFn: ({ signal }) =>
      readRecord({ by: "", find: "" }, undefined, signal),
    queryKey: ["staff", "record", "latest"],
  });
  if (!report) return <Waiting error={error} retry={refetch} />;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-0 md:p-4 md:pt-0">
      <Metrics chosen={chosen} report={report} />
      <div className="mt-3 grid items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <ReportChart chosen={chosen} report={report} />
        <Panel
          action={<PanelLink href="/staff/record">Record</PanelLink>}
          title="Latest from staff"
        >
          <div className="px-4 pt-1 pb-4">
            {latest.data ? (
              <Past entries={latest.data.entries.slice(0, 6)} />
            ) : (
              <Waiting error={latest.error} retry={latest.refetch} />
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
