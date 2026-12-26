"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Said } from "@/components/account/fields";
import { ask, type Trouble } from "@/components/account/request";
import { RowAction, SettingsRow } from "@/components/account/SettingsRow";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type {
  ConnectedAppList,
  ConnectedAppPermissions,
  ManagedConnectedApp,
} from "@/lib/api/shapes/connect";
import { holding, isUnusedApp } from "@/lib/connected-app-standing";
import { wakeLine } from "@/lib/linkable-apps";
import type { Permission } from "@/lib/permissions";
import { usedAgo } from "@/lib/used-ago";
import { PermissionSwitches } from "./PermissionSwitches";

export function ConnectedApps() {
  const [apps, setApps] = useState<ManagedConnectedApp[]>();
  const [asking, setAsking] = useState<ManagedConnectedApp | "unused">();
  const [turnedOn, setTurnedOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();

  const load = useCallback(async () => {
    const answer = await ask<ConnectedAppList>("GET", "/v1/connected-apps");
    setTrouble(answer.trouble);
    if (!answer.trouble)
      setApps(answer.data.items.filter((app) => !app.revokedAt));
  }, []);

  useEffect(() => void load(), [load]);

  async function allow(app: ManagedConnectedApp, permissions: Permission[]) {
    setBusy(true);
    const answer = await ask<ConnectedAppPermissions>(
      "PUT",
      `/v1/connected-apps/${app.id}/permissions`,
      { permissions },
    );
    if (answer.trouble) setTrouble(answer.trouble);
    else {
      const on = (list: Permission[]) => list.includes("work:receive");
      if (on(permissions) !== on(app.permissions))
        setTurnedOn(on(permissions) ? app.id : "");
      await load();
    }
    setBusy(false);
  }

  async function unlink() {
    if (!asking) return;
    setBusy(true);
    const which = asking === "unused" ? "unused" : asking.id;
    const answer = await ask("DELETE", `/v1/connected-apps/${which}`);
    setAsking(undefined);
    if (answer.trouble) setTrouble(answer.trouble);
    else await load();
    setBusy(false);
  }

  if (!apps)
    return trouble ? (
      <SettingsRow
        action={
          <RowAction about="Linked apps" onClick={() => void load()}>
            Try again
          </RowAction>
        }
        label="Linked apps"
        value="Your linked apps didn't load."
      />
    ) : null;

  const unused = apps.filter((app) => isUnusedApp(app)).length;
  return (
    <>
      {apps.map((app) => (
        <SettingsRow
          key={app.id}
          label={app.appName}
          note={
            <>
              <p>
                {[usedAgo(app.lastSeenAt), holding(app)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="mt-2 mb-3">
                <PermissionSwitches
                  disabled={busy}
                  granted={app.permissions}
                  onChange={(permissions) => void allow(app, permissions)}
                />
                {turnedOn === app.id ? (
                  <output className="mt-1 block text-ink">
                    {wakeLine(app.appName)}
                  </output>
                ) : null}
              </div>
            </>
          }
          value={
            <>
              <span className="min-w-0 flex-1">{app.name}</span>
              <RowAction
                about={`${app.appName}, ${app.name}`}
                className="-mr-4"
                onClick={() => setAsking(app)}
              >
                Unlink
              </RowAction>
            </>
          }
        />
      ))}
      <Said trouble={trouble} wait={0} />
      <div className="-ml-4 flex flex-wrap sm:pl-42">
        <Button
          render={<Link href="/connect?returnTo=/settings%23connected-apps" />}
          className="text-ink"
          variant="ghost"
        >
          {apps.length ? "Link another app" : "Link an app"}
        </Button>
        {unused > 1 ? (
          <Button onClick={() => setAsking("unused")} variant="ghost">
            Unlink {unused} unused apps
          </Button>
        ) : null}
      </div>
      <AlertDialog
        onOpenChange={(open) => (open ? null : setAsking(undefined))}
        open={Boolean(asking)}
      >
        <AlertDialogContent>
          <AlertDialogTitle>
            {asking === "unused"
              ? `Unlink ${unused} apps?`
              : `Unlink ${asking?.appName}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {asking === "unused"
              ? "None of them has been used in the last 30 days."
              : "Works waiting for it won't arrive. The works it already has stay there."}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogCancel>
            <Button loading={busy} onClick={() => void unlink()} variant="stop">
              Unlink
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
