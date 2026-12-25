"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkConnectedApp, WorkConnectedAppList } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import type { Getting, ShownItem } from "@/lib/setups";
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

export function useSetupSending(items: ShownItem[]) {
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
    (work: Getting) => fresh[work.id] ?? work.apps,
    [fresh],
  );
  const apps = useMemo(() => {
    const seen = new Map<string, WorkConnectedApp>();
    for (const work of works)
      for (const app of appsOf(work)) {
        const known = seen.get(app.connectedAppId);
        if (!known || (!opens(known) && opens(app)))
          seen.set(app.connectedAppId, app);
      }
    return [...seen.values()];
  }, [appsOf, works]);
  const receiving = apps.filter((one) => one.receivePermission);
  const app =
    receiving.find((one) => one.connectedAppId === chosen) ??
    receiving.find(
      (one) => one.appName.toLowerCase() === works[0]?.readerApp,
    ) ??
    receiving[0];
  const off = app ? undefined : apps.find((one) => !one.receivePermission);
  const called = app ? appCalled(app, apps) : "";

  const read = useCallback(async (id: string) => {
    const { value } = await ask<WorkConnectedAppList>(
      "GET",
      `/works/${id}/connected-apps`,
    );
    if (value) setFresh((now) => ({ ...now, [id]: value.items }));
  }, []);

  const standing = (work: Getting): Standing | undefined => {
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
    return hasLatest(own, work.latestVersion?.recordedAt) ? "has" : "missing";
  };
  const goes = (work: Getting) => {
    const now = standing(work);
    if (!now || now === "waiting" || now === "unopened") return false;
    return now !== "has" && now !== "arrived";
  };
  const going = works.filter(goes);
  const waitingFor = works
    .filter((work) => standing(work) === "waiting")
    .map((work) => work.id)
    .join(" ");

  useEffect(() => {
    if (!waitingFor) return;
    let looks = 0;
    const timer = setInterval(() => {
      if (document.hidden || looks++ > LOOKS) return;
      for (const id of waitingFor.split(" ")) void read(id);
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [read, waitingFor]);

  async function send(leaving: Getting[], onSent: (work: Getting) => void) {
    if (!app || busy || !leaving.length) return;
    setBusy(true);
    setTrouble("");
    const missed: string[] = [];
    let why = "";
    for (const work of leaving) {
      const { error } = await ask("POST", `/works/${work.id}/sends`, {
        body: { connectedAppId: app.connectedAppId },
      });
      if (error) {
        missed.push(work.name);
        why = error;
      } else {
        setSent((now) => [...now, work.id]);
        onSent(work);
      }
      await read(work.id);
    }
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
    await Promise.all(works.map((work) => read(work.id)));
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
    readAll: () => Promise.all(works.map((work) => read(work.id))),
    send,
    standing,
    trouble,
    turnOn,
    works,
  };
}
