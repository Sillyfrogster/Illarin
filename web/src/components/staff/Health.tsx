"use client";

import { useQuery } from "@tanstack/react-query";
import { readHealth } from "@/lib/api/staff";
import { atTime, onDate, Panel, PanelLink, since, Waiting } from "./parts";

export function Health() {
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readHealth(signal),
    queryKey: ["staff", "health"],
    refetchInterval: 60_000,
  });
  const rows = data && [
    {
      good: true,
      label: "Site",
      value: `Up since ${onDate(data.since)}, ${atTime(data.since)}`,
    },
    {
      good: !data.backupLate && !data.backupFailed,
      label: "Last backup",
      value: data.backup ? since(data.backup) : "Never",
      wrong: data.backupFailed ? "The next one failed" : "Late",
    },
    {
      good: !data.emailFailing,
      label: "Emails",
      value: data.emailFailing
        ? "Failing"
        : data.email
          ? `Sent ${since(data.email)}`
          : "None sent yet",
    },
    { good: !data.diskLow, label: "Disk", value: `${data.diskUsed}% full` },
    {
      good: !data.errors,
      label: "Errors in 24 hours",
      value: data.errors.toLocaleString("en-US"),
    },
  ];
  return (
    <Panel
      action={<PanelLink href="/staff/errors">Errors</PanelLink>}
      title="Is it running?"
    >
      {rows ? (
        <dl className="grid flex-1 content-around px-4 pb-3">
          {rows.map((one) => (
            <div
              className="flex items-center gap-3 border-b border-rule/40 py-3 text-ui last:border-0"
              key={one.label}
            >
              <dt className="flex items-center gap-3 text-mute">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{
                    background: one.good ? "var(--green)" : "var(--rose)",
                  }}
                />
                {one.label}
              </dt>
              <dd className="ml-auto text-right font-medium text-ink">
                {one.value}
                {!one.good && one.wrong && data.backup ? (
                  <span className="block text-meta font-normal text-mute">
                    {one.wrong}
                  </span>
                ) : null}
                {one.good ? null : (
                  <span className="sr-only">, needs a look</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <Waiting error={error} retry={refetch} />
      )}
    </Panel>
  );
}
