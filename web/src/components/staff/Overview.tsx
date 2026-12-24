"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Flag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { readRecord } from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { Health } from "./Health";
import { useHeld } from "./held";
import { Metrics, ReportChart, useReport } from "./metrics";
import { ago, Panel, PanelLink, Past, Table, Waiting } from "./parts";
import {
  ABOUT,
  HOW_MANY,
  nameOf,
  useOpenCases,
  WAITED,
  WHY,
} from "./reports-table";

export function Overview() {
  const isAdmin = useAuth().account?.role === "admin";
  const chosen = useReport();
  const { data: report, error, refetch } = chosen.query;
  const router = useRouter();
  const { isHeld } = useHeld();
  const open = useOpenCases();
  if (!report) return <Waiting error={error} retry={refetch} />;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-0 md:p-4 md:pt-0">
      <Metrics chosen={chosen} first={<OpenReports />} report={report} />
      <div className="mt-3 grid items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel
          action={<PanelLink href="/staff/reports">Open reports</PanelLink>}
          title="Needs a decision"
        >
          {open.data ? (
            <div className="staff-list">
              <Table
                columns={[ABOUT, WHY, HOW_MANY, WAITED]}
                empty="Nothing is waiting."
                idOf={(one) => one.id}
                label="Reports that need a decision"
                nameOf={nameOf}
                onOpen={(id) => router.push(`/staff/reports?open=${id}`)}
                rows={open.data.cases
                  .filter((one) => !isHeld(one.id))
                  .slice(0, 5)}
              />
            </div>
          ) : (
            <Waiting error={open.error} retry={open.refetch} />
          )}
        </Panel>
        {isAdmin ? <Health /> : <Latest />}
        <div className={cn("grid", !isAdmin && "xl:col-span-2")}>
          <ReportChart chosen={chosen} report={report} />
        </div>
        {isAdmin ? <Latest /> : null}
      </div>
    </div>
  );
}

function Latest() {
  const latest = useQuery({
    queryFn: ({ signal }) => readRecord({}, undefined, signal),
    queryKey: ["staff", "record", "latest"],
  });
  return (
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
  );
}

function OpenReports() {
  const counts = useOpenCases().data?.counts;
  const { closing } = useHeld();
  const open = Math.max(0, (counts?.open ?? 0) - closing);
  const urgent = counts?.urgent ?? 0;
  const Icon = open || !counts ? Flag : CircleCheck;
  return (
    <Link
      className={cn(
        "flex items-start justify-between rounded-art px-4 py-3.5 transition-[filter] duration-80 hover:brightness-110",
        focusRing,
      )}
      data-tone={urgent ? "rose" : open || !counts ? "violet" : "green"}
      href="/staff/reports"
    >
      <span>
        <span className="block text-meta font-medium">Open reports</span>
        <span className="mt-0.5 block text-name-m font-semibold tracking-[-0.03em] text-ink">
          {counts ? open : "…"}
        </span>
        <span className="block text-meta">
          {urgent
            ? `${urgent} could hurt someone`
            : counts?.oldest
              ? `Oldest ${ago(counts.oldest)}`
              : counts
                ? "All done"
                : "Loading"}
        </span>
      </span>
      <Icon aria-hidden="true" className="size-5" />
    </Link>
  );
}
