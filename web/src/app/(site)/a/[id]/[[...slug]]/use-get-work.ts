"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type {
  WorkConnectedApp,
  WorkConnectedAppList,
  WorkDetail,
} from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import {
  isWaiting,
  mainAction,
  orderedFormats,
  readerAppFormat,
  sendSetupState,
} from "@/lib/work-send";

// an open app takes a work within seconds, so look often at first and ease off
const nextLook = (looks: number) =>
  looks < 12 ? 1000 : looks < 40 ? 3000 : 15000;
const LOOKS = 100;

export type Work = Pick<
  WorkDetail,
  | "id"
  | "name"
  | "type"
  | "downloads"
  | "appFormats"
  | "readerApp"
  | "original"
  | "isOwner"
  | "hasPrivatePrompts"
  | "allowedApps"
  | "installedAppVersions"
  | "media"
  | "latestVersion"
>;

export function useGetWork({
  connectedApps: initialApps,
  sendable,
  work,
}: {
  connectedApps: WorkConnectedApp[];
  sendable: boolean;
  work: Work;
}) {
  const { account } = useAuth();
  const [connectedApps, setConnectedApps] = useState(initialApps);
  const [busy, setBusy] = useState(false);
  const [enablingApp, setEnablingApp] = useState("");
  const [failure, setFailure] = useState("");
  const [turnedOn, setTurnedOn] = useState("");

  const read = useCallback(async () => {
    const { data } = await api<WorkConnectedAppList>(
      "GET",
      `/v1/works/${work.id}/connected-apps`,
      { cache: "no-store" },
    );
    if (data) setConnectedApps(data.items);
  }, [work.id]);

  useEffect(() => {
    if (account === undefined) return;
    if (!account || !sendable) {
      setConnectedApps([]);
      return;
    }
    void read().catch(() => {});
  }, [account, sendable, read]);

  const waiting = connectedApps.some((one) => isWaiting(one.send));
  useEffect(() => {
    if (!waiting) return;
    let looks = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      looks += 1;
      if (!document.hidden) void read().catch(() => {});
      if (looks < LOOKS) timer = setTimeout(look, nextLook(looks));
    };
    const back = () => {
      if (!document.hidden) void read().catch(() => {});
    };
    timer = setTimeout(look, nextLook(0));
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [waiting, read]);

  async function act(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setFailure("");
    try {
      const { error, response } = await api<unknown>(method, path, { body });
      if (!response.ok) {
        setFailure(
          typeof error === "object" &&
            error !== null &&
            "error" in error &&
            typeof error.error === "string"
            ? error.error
            : "That didn't work. Try again.",
        );
        return false;
      }
      await read();
      return true;
    } catch {
      setFailure("Can't reach Illarin. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const send = (app: WorkConnectedApp) =>
    act(`/v1/works/${work.id}/sends`, "POST", {
      connectedAppId: app.connectedAppId,
    });

  const dismiss = (app: WorkConnectedApp) =>
    app.send ? act(`/v1/sends/${app.send.id}`, "DELETE") : undefined;

  async function enableReceive(app: WorkConnectedApp) {
    if (enablingApp || busy) return;
    setEnablingApp(app.connectedAppId);
    setFailure("");
    const permissions = app.reportsLibrary
      ? ["work:receive", "library:sync"]
      : ["work:receive"];
    try {
      const { error, response } = await api<unknown>(
        "PUT",
        `/v1/connected-apps/${app.connectedAppId}/permissions`,
        { body: { permissions } },
      );
      if (!response.ok) {
        setFailure(
          typeof error === "object" &&
            error !== null &&
            "error" in error &&
            typeof error.error === "string"
            ? error.error
            : `Deliveries weren't turned on for ${app.appName}. Try again.`,
        );
        return;
      }
      setTurnedOn(app.connectedAppId);
      await read();
    } catch {
      setFailure("Can't reach Illarin. Check your connection and try again.");
    } finally {
      setEnablingApp("");
    }
  }

  const forApp = readerAppFormat(work.appFormats, work.readerApp);
  const formats = orderedFormats(work.downloads, forApp?.format ?? null);
  const downloads = work.hasPrivatePrompts ? [] : formats;
  const receiving = connectedApps.filter((one) => one.canReceive);
  const main = mainAction({
    connected: connectedApps,
    downloads,
    forApp,
    readerApp: work.readerApp,
  });

  const setup =
    !main && sendable
      ? sendSetupState({
          account,
          allowedApps: work.allowedApps,
          connectedApps,
        })
      : null;

  return {
    account,
    busy,
    connectedApps,
    dismiss,
    downloads,
    enableReceive,
    enablingApp,
    failure,
    main,
    read,
    receiving,
    send,
    setup,
    turnedOn,
    waiting,
  };
}
