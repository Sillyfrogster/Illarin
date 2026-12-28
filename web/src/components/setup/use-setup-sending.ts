"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkConnectedApp } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import type { QueuedSend, SetupApps } from "@/lib/api/shapes";
import type { SetupGet, ShownItem } from "@/lib/setups";
import { appCalled, hasLatest, isWaiting } from "@/lib/work-send";

const LOOK_MS = 2500;
const LOOKS = 60;

export type Standing =
  | "arrived"
  | "failed"
  | "has"
  | "missing"
  | "older"
  | "unopened"
  | "waiting";

export type Sending = ReturnType<typeof useSetupSending>;

const opens = (app: WorkConnectedApp) =>
  app.formatSupported && app.installSupported;

export function useSetupSending(id: string, items: ShownItem[]) {
  const works = useMemo(
    () => items.flatMap((one) => (one.get ? [one.get] : [])),
    [items],
  );
  const [fresh, setFresh] = useState<Record<string, WorkConnectedApp[]>>({});
  const [chosen, setChosen] = useState<string>();
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");

  const appsOf = useCallback(
    (work: SetupGet) => fresh[work.id] ?? work.apps,
    [fresh],
  );
  const linked = useMemo(() => {
    const seen = new Map<string, WorkConnectedApp>();
    for (const work of works)
      for (const app of appsOf(work)) {
        const known = seen.get(app.connectedAppId);
        if (!known || (!opens(known) && opens(app)))
          seen.set(app.connectedAppId, app);
      }
    return [...seen.values()];
  }, [appsOf, works]);
  const apps = linked.filter(opens);
  const receiving = apps.filter((one) => one.receivePermission);
  const app =
    receiving.find((one) => one.connectedAppId === chosen) ??
    receiving.find(
      (one) => one.appName.toLowerCase() === works[0]?.readerApp,
    ) ??
    receiving[0];
  const off = app ? undefined : apps.find((one) => !one.receivePermission);
  const unable = apps.length ? undefined : linked[0];
  const called = app ? appCalled(app, apps) : "";

  const read = useCallback(async () => {
    const { value } = await ask<SetupApps>(
      "GET",
      `/setups/${id}/connected-apps`,
    );
    if (value) setFresh(value.works);
  }, [id]);

  const standing = (work: SetupGet): Standing | undefined => {
    const own = appsOf(work).find(
      (one) => one.connectedAppId === app?.connectedAppId,
    );
    if (!own) return undefined;
    if (!opens(own)) return "unopened";
    if (isWaiting(own.send)) return "waiting";
    if (own.send?.state === "failed") return "failed";
    if (own.send?.state === "delivered" && sent.includes(work.id))
      return "arrived";
    if (own.updateAvailable) return "older";
    return hasLatest(own) ? "has" : "missing";
  };
  const goes = (work: SetupGet) => {
    const now = standing(work);
    if (!now || now === "waiting" || now === "unopened") return false;
    return now !== "has" && now !== "arrived";
  };
  const going = works.filter(goes);
  const waiting = works.some((work) => standing(work) === "waiting");

  useEffect(() => {
    if (!waiting) return;
    let looks = 0;
    const timer = setInterval(() => {
      if (!document.hidden && looks++ <= LOOKS) void read();
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [read, waiting]);

  async function send(leaving: SetupGet[], onSent: (work: SetupGet) => void) {
    if (!app || busy || !leaving.length) return;
    setBusy(true);
    setTrouble("");
    const missed: string[] = [];
    let why = "";
    for (const work of leaving) {
      const { error, value } = await ask<QueuedSend>(
        "POST",
        `/works/${work.id}/sends`,
        { body: { connectedAppId: app.connectedAppId } },
      );
      if (value) {
        setFresh((now) => ({
          ...now,
          [work.id]: (now[work.id] ?? work.apps).map((one) =>
            one.connectedAppId === app.connectedAppId
              ? { ...one, send: value }
              : one,
          ),
        }));
        setSent((now) => [...now, work.id]);
        onSent(work);
      } else {
        missed.push(work.name);
        why = error ?? "";
      }
    }
    if (missed.length) await read();
    setBusy(false);
    if (missed.length)
      setTrouble(
        missed.length === 1 ? `${missed[0]} wasn’t sent. ${why}` : why,
      );
  }

  async function turnOn() {
    if (!off) return;
    setBusy(true);
    const { error } = await ask(
      "PUT",
      `/connected-apps/${off.connectedAppId}/permissions`,
      {
        body: {
          permissions: off.reportsLibrary
            ? ["work:receive", "library:sync"]
            : ["work:receive"],
        },
      },
    );
    setTrouble(error ?? "");
    await read();
    setBusy(false);
  }

  return {
    app,
    apps: receiving,
    busy,
    called,
    choose: setChosen,
    going,
    off,
    read,
    send,
    standing,
    trouble,
    turnOn,
    unable,
    works,
  };
}
