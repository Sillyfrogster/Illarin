"use client";

import { Plug, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ItemGroup } from "@/components/ui/item";
import { refusalMessage } from "@/lib/answer";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/auth";
import {
  isConnectedAppList,
  isUnusedApp,
  type ManagedConnectedApp,
} from "@/lib/connected-app-standing";
import type { Permission } from "@/lib/permissions";
import { ConnectedAppRow } from "./ConnectedAppRow";

type Notice = { kind: "said" | "trouble"; message: string };

const UNREACHABLE = "Can't reach Illarin. Check your connection and try again.";

export function ConnectedApps() {
  const { account } = useAuth();
  const [apps, setApps] = useState<ManagedConnectedApp[] | null | undefined>(
    undefined,
  );
  const [loadTrouble, setLoadTrouble] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [removing, setRemoving] = useState("");
  const [removingUnused, setRemovingUnused] = useState(false);
  const [confirmingUnused, setConfirmingUnused] = useState(false);
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    setLoadTrouble("");
    setApps(undefined);
    try {
      const { data, error, response } = await api<unknown>(
        "GET",
        "/v1/connected-apps",
        { cache: "no-store" },
      );
      const answer = response.ok ? data : error;
      if (!response.ok) {
        setLoadTrouble(
          refusalMessage(answer, "Illarin could not read your linked apps."),
        );
        setApps(null);
        return;
      }
      if (!isConnectedAppList(answer)) {
        setLoadTrouble("Illarin returned an incomplete list of linked apps.");
        setApps(null);
        return;
      }
      setApps(answer.items.filter((app) => !app.revokedAt));
    } catch {
      setLoadTrouble(UNREACHABLE);
      setApps(null);
    }
  }, []);

  useEffect(() => {
    if (account === undefined) return;
    if (!account) {
      setApps([]);
      return;
    }
    void load();
  }, [account, load]);

  if (!account) return null;

  const busy = Boolean(removing || removingUnused || saving);
  const unusedCount = (apps ?? []).filter((app) => isUnusedApp(app)).length;

  async function changePermissions(
    app: ManagedConnectedApp,
    granted: Permission[],
  ) {
    if (busy) return;
    setNotice(null);
    setSaving(app.id);
    const named = `${app.appName} — ${app.name}`;
    try {
      const { data, error, response } = await api<{
        permissions: Permission[];
      }>("PUT", `/v1/connected-apps/${app.id}/permissions`, {
        body: { permissions: granted },
      });
      if (!response.ok || !data) {
        setNotice({
          kind: "trouble",
          message: refusalMessage(
            error,
            `Illarin could not change what ${named} may do. Try again.`,
          ),
        });
        return;
      }
      const shares = data.permissions.includes("library:sync");
      setApps(
        (current) =>
          current?.map((one) =>
            one.id === app.id
              ? {
                  ...one,
                  permissions: data.permissions,
                  installed: shares ? one.installed : 0,
                  updatesAvailable: shares ? one.updatesAvailable : 0,
                }
              : one,
          ) ?? current,
      );
      setNotice({ kind: "said", message: `Saved what ${named} may do.` });
    } catch {
      setNotice({ kind: "trouble", message: UNREACHABLE });
    } finally {
      setSaving("");
    }
  }

  async function remove(app: ManagedConnectedApp) {
    if (busy) return;
    setNotice(null);
    setRemoving(app.id);
    const named = `${app.appName} — ${app.name}`;
    try {
      const { error, response } = await api<void>(
        "DELETE",
        `/v1/connected-apps/${app.id}`,
      );
      if (!response.ok) {
        setNotice({
          kind: "trouble",
          message: refusalMessage(error, `${named} could not be removed.`),
        });
        return;
      }

      setApps(
        (current) => current?.filter((one) => one.id !== app.id) ?? current,
      );
      setNotice({
        kind: "said",
        message: `Removed ${named}. It can no longer reach your account.`,
      });
    } catch {
      setNotice({ kind: "trouble", message: UNREACHABLE });
    } finally {
      setRemoving("");
    }
  }

  async function removeUnused() {
    if (busy) return;
    setNotice(null);
    setRemovingUnused(true);
    try {
      const { data, error, response } = await api<{ removed: number }>(
        "DELETE",
        "/v1/connected-apps/unused",
      );
      if (!response.ok) {
        setNotice({
          kind: "trouble",
          message: refusalMessage(
            error,
            "Unused linked apps could not be removed.",
          ),
        });
        return;
      }
      setConfirmingUnused(false);
      await load();
      const count = data?.removed ?? 0;
      setNotice({
        kind: "said",
        message:
          count === 1
            ? "Removed 1 unused linked app."
            : `Removed ${count} unused linked apps.`,
      });
    } catch {
      setNotice({ kind: "trouble", message: UNREACHABLE });
    } finally {
      setRemovingUnused(false);
    }
  }

  return (
    <section aria-labelledby="connected-apps">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 max-w-[52ch]">
          <h2
            className="font-display text-section font-medium tracking-tight text-ink"
            id="connected-apps"
          >
            Linked apps
          </h2>
          <p className="mt-2 font-prose text-ui text-mute">
            Each entry is one app installation you approved. Remove one to stop
            its access immediately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {unusedCount > 0 ? (
            confirmingUnused ? (
              <>
                <Button
                  disabled={busy}
                  loading={removingUnused}
                  onClick={() => void removeUnused()}
                  variant="stop"
                >
                  {removingUnused ? "Removing" : `Remove ${unusedCount} unused`}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => setConfirmingUnused(false)}
                  variant="ghost"
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                disabled={busy}
                onClick={() => setConfirmingUnused(true)}
                variant="ghost"
              >
                Remove all unused
              </Button>
            )
          ) : null}
          <Button asChild variant="secondary">
            <Link href="/connect">Link an app</Link>
          </Button>
        </div>
      </div>

      {notice ? (
        <div className="mt-5">
          {notice.kind === "trouble" ? (
            <Alert tone="stop">{notice.message}</Alert>
          ) : (
            <Alert tone="done">{notice.message}</Alert>
          )}
        </div>
      ) : null}

      <div aria-busy={apps === undefined} className="mt-6">
        {apps === undefined ? (
          <p aria-live="polite" className="font-ui text-ui text-mute">
            Loading your linked apps…
          </p>
        ) : apps === null ? (
          <div className="flex flex-wrap items-center gap-4 rounded-plate bg-stop-wash px-5 py-4">
            <RotateCcw
              aria-hidden="true"
              className="size-5 shrink-0 text-stop"
              strokeWidth={1.6}
            />
            <p className="min-w-0 flex-1 basis-56 font-ui text-ui text-ink">
              {loadTrouble}
            </p>
            <Button onClick={() => void load()} variant="secondary">
              Try again
            </Button>
          </div>
        ) : apps.length === 0 ? (
          <div className="flex flex-wrap items-center gap-4 rounded-plate bg-deep px-6 py-6">
            <Plug
              aria-hidden="true"
              className="size-6 shrink-0 text-mute"
              strokeWidth={1.5}
            />
            <p className="min-w-0 flex-1 basis-64 font-prose text-ui text-mute">
              No linked apps. Start linking in your app, then enter the code it
              shows you.
            </p>
          </div>
        ) : (
          <ItemGroup label="Linked apps">
            {apps.map((app) => (
              <ConnectedAppRow
                app={app}
                busy={busy}
                key={app.id}
                onPermissions={(granted) =>
                  void changePermissions(app, granted)
                }
                onRemove={() => void remove(app)}
                removing={removing === app.id}
              />
            ))}
          </ItemGroup>
        )}
      </div>
    </section>
  );
}
