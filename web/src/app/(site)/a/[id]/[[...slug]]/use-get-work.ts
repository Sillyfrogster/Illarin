"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

const POLL_INTERVAL_MS = 8000;
const POLL_LIMIT = 20;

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
  const polls = useRef(0);

  const read = useCallback(async () => {
    const { data } = await api<WorkConnectedAppList>(
      "GET",
      `/v1/works/${work.id}/connected-apps`,
      { cache: "no-store" },
    );
    setConnectedApps(data?.items ?? []);
  }, [work.id]);

  useEffect(() => {
    if (account === undefined) return;
    if (!account || !sendable) {
      setConnectedApps([]);
      return;
    }
    void read();
  }, [account, sendable, read]);

  const waiting = connectedApps.some((one) => isWaiting(one.send));
  useEffect(() => {
    if (!waiting) {
      polls.current = 0;
      return;
    }
    const timer = setInterval(() => {
      polls.current += 1;
      if (polls.current > POLL_LIMIT) {
        clearInterval(timer);
        return;
      }
      void read();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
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
            : "Illarin could not do that. Try again in a moment.",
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
            : `Illarin could not turn on receiving for ${app.name}. Try again.`,
        );
        return;
      }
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
  const original = work.isOwner ? work.original : null;
  const main = mainAction({
    connected: connectedApps,
    downloads,
    forApp,
    hasOriginal: original !== null,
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
    original,
    receiving,
    send,
    setup,
    waiting,
  };
}
