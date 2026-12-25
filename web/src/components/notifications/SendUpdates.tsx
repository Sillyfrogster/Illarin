"use client";

import { Check, SendHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import type { Notification } from "@/lib/api/notifications";
import { workDisplayName } from "@/lib/work-name";
import { Cover } from "./Cover";

type App = NonNullable<Notification["sendTo"]>[number];
type Work = NonNullable<Notification["work"]>;
type Progress = "ready" | "sending" | "sent" | "failed";

async function send(work: Work, app: App): Promise<boolean> {
  try {
    const { response } = await api<unknown>(
      "POST",
      `/v1/works/${encodeURIComponent(work.id)}/sends`,
      { body: { connectedAppId: app.connectedAppId } },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export function SendUpdates({
  again,
  apps,
  work,
}: {
  again: boolean;
  apps: App[];
  work: Work;
}) {
  return (
    <div className="relative z-1 mt-2.5 flex w-fit flex-wrap gap-2">
      {apps.map((app) => (
        <SendOne
          again={again}
          app={app}
          key={app.connectedAppId}
          named={
            apps.filter((one) => one.appName === app.appName).length > 1
              ? app.name
              : app.appName
          }
          work={work}
        />
      ))}
    </div>
  );
}

function SendOne({
  again,
  app,
  named,
  work,
}: {
  again: boolean;
  app: App;
  named: string;
  work: Work;
}) {
  const [progress, setProgress] = useState<Progress>(
    app.waiting ? "sent" : "ready",
  );
  if (progress === "sent") return <OnItsWay app={named} it="it" />;
  return (
    <div>
      <Button
        loading={progress === "sending"}
        onClick={async () => {
          setProgress("sending");
          setProgress((await send(work, app)) ? "sent" : "failed");
        }}
        size="compact"
      >
        {progress === "sending" ? null : <SendHorizontal aria-hidden="true" />}
        {again ? "Send again" : `Send update to ${named}`}
      </Button>
      {progress === "failed" ? (
        <p className="mt-1.5 text-meta text-stop" role="alert">
          {workDisplayName(work.name)} didn’t reach {named}. Try again.
        </p>
      ) : null}
    </div>
  );
}

const OnItsWay = ({ app, it }: { app: string; it: "it" | "they" }) => (
  <output className="flex items-center gap-1.5 text-meta text-ink">
    <Check aria-hidden="true" className="size-3.5 text-accent" />
    Open {app} and {it} will arrive.
  </output>
);

type Update = { app: App; work: Work };

export const updatesIn = (entries: Notification[]): Update[] =>
  entries.flatMap(({ sendTo, type, work }) =>
    work && type === "work_updated"
      ? (sendTo ?? [])
          .filter((app) => !app.waiting)
          .map((app) => ({ app, work }))
      : [],
  );

export function SendAll({ updates }: { updates: Update[] }) {
  const [progress, setProgress] = useState<Progress>("ready");
  const [left, setLeft] = useState<Update[]>();
  const waiting = left ?? updates;
  const works = [...new Map(waiting.map((one) => [one.work.id, one.work]))];
  const names = [...new Set(waiting.map((one) => one.app.appName))];
  const app = names.length === 1 ? names[0] : "your apps";

  async function sendAll() {
    setLeft(waiting);
    setProgress("sending");
    const missed = [];
    for (const one of waiting)
      if (!(await send(one.work, one.app))) missed.push(one);
    setLeft(missed.length ? missed : waiting);
    setProgress(missed.length ? "failed" : "sent");
  }

  return (
    <div className="mx-1 mb-2 flex items-center gap-4 rounded-art bg-fill p-3">
      <span aria-hidden="true" className="flex shrink-0 gap-1">
        {works.slice(0, 3).map(([id, work]) => (
          <Cover className="w-9" key={id} work={work} />
        ))}
      </span>
      <p className="min-w-0 flex-1 text-ui leading-snug text-ink">
        {progress === "sent"
          ? `Open ${app} and they will arrive.`
          : progress === "failed"
            ? `${works.length} didn’t reach ${app}.`
            : `${works.length} updates for ${app}`}
      </p>
      {progress === "sent" ? (
        <Check aria-hidden="true" className="mr-2 size-4 text-accent" />
      ) : (
        <Button
          loading={progress === "sending"}
          onClick={() => void sendAll()}
          size="compact"
          variant="primary"
        >
          {progress === "failed" ? "Try again" : "Send all"}
        </Button>
      )}
    </div>
  );
}
