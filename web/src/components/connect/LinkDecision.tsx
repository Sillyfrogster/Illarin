"use client";

import { useState } from "react";
import { Said } from "@/components/account/fields";
import type { Trouble } from "@/components/account/request";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PendingCodeConnection } from "@/lib/api/shapes/connect";
import type { Permission } from "@/lib/permissions";
import { usedAgo } from "@/lib/used-ago";
import { PermissionSwitches } from "./PermissionSwitches";

// apps can share a name, so one running right now is likely on another computer
const STILL_IN_USE_MS = 10 * 60 * 1000;

export type Choice = { permissions: Permission[]; replaces?: string };

export function LinkDecision({
  asked,
  busy,
  onDecide,
  trouble,
}: {
  asked: PendingCodeConnection;
  busy: "" | "link" | "refuse";
  onDecide: (choice: Choice | null) => void;
  trouble?: Trouble;
}) {
  const earlier = asked.linked[0];
  const named = earlier?.namedByApp;
  const inUse =
    !named &&
    earlier?.lastSeenAt &&
    Date.now() - new Date(earlier.lastSeenAt).getTime() < STILL_IN_USE_MS;
  const [granted, setGranted] = useState<Permission[]>(
    asked.permissions.filter((one) => one === "work:receive"),
  );
  const [replace, setReplace] = useState(Boolean(earlier) && !inUse);
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <PermissionSwitches
          asked={asked.permissions}
          disabled={Boolean(busy)}
          granted={granted}
          onChange={setGranted}
        />
        {named ? (
          <p className="text-meta text-mute">
            This replaces the old link to {asked.appName}.{" "}
            {usedAgo(earlier.lastSeenAt)}.
          </p>
        ) : earlier ? (
          <Switch
            checked={replace}
            disabled={Boolean(busy)}
            hint={`You already linked ${asked.appName}. ${usedAgo(earlier.lastSeenAt)}.`}
            label="Replace the old link"
            onCheckedChange={setReplace}
          />
        ) : null}
      </div>
      <Said trouble={trouble} wait={0} />
      <div className="grid gap-2">
        <Button
          className="h-11"
          disabled={Boolean(busy)}
          loading={busy === "link"}
          onClick={() =>
            onDecide({
              permissions: granted,
              ...(earlier && replace ? { replaces: earlier.id } : {}),
            })
          }
          variant="primary"
        >
          Link {asked.appName}
        </Button>
        <Button
          disabled={Boolean(busy)}
          loading={busy === "refuse"}
          onClick={() => onDecide(null)}
          variant="ghost"
        >
          I didn&rsquo;t start this
        </Button>
      </div>
    </div>
  );
}
