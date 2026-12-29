"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SignedInDevice } from "@/lib/api/shapes/account";
import { usedAgo } from "@/lib/used-ago";
import { Said } from "./fields";
import { ask, type Trouble } from "./request";
import { RowAction, SettingsRow } from "./SettingsRow";

const SHOWN = 3;

export function DeviceRows({
  devices,
  onChanged,
}: {
  devices: SignedInDevice[];
  onChanged: () => Promise<unknown>;
}) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [trouble, setTrouble] = useState<Trouble>();
  const ordered = [...devices].sort((a, b) => Number(b.here) - Number(a.here));
  const others = devices.filter((one) => !one.here).length;

  async function signOut(id: string) {
    setBusy(id || "all");
    const answer = await ask(
      "DELETE",
      id ? `/v1/account/devices/${id}` : "/v1/account/devices",
    );
    setTrouble(answer.trouble);
    await onChanged();
    setBusy("");
  }

  return (
    <SettingsRow
      label="Devices"
      value={
        <ul className="grid w-full list-none gap-3 pt-1 sm:pt-1.5">
          {(all ? ordered : ordered.slice(0, SHOWN)).map((one) => (
            <li
              className="flex items-start gap-4 bigtext:flex-col bigtext:gap-1"
              key={one.id}
            >
              <span className="min-w-0 flex-1">
                {one.name || "Unknown device"}
                <span className="block text-meta text-mute">
                  {one.here ? "This device" : usedAgo(one.lastUsedAt)}
                </span>
              </span>
              {one.here ? null : (
                <RowAction
                  about={one.name || "Unknown device"}
                  className="-my-0.5 -mr-4 bigtext:ml-[-1rem]"
                  loading={busy === one.id}
                  onClick={() => void signOut(one.id)}
                >
                  Sign out
                </RowAction>
              )}
            </li>
          ))}
          {ordered.length > SHOWN || others > 1 ? (
            <li className="-ml-4 flex flex-wrap">
              {ordered.length > SHOWN && !all ? (
                <Button onClick={() => setAll(true)} variant="ghost">
                  Show all {ordered.length}
                </Button>
              ) : null}
              {others > 1 ? (
                <Button
                  className="bigtext:h-auto bigtext:max-w-full bigtext:shrink bigtext:py-2 bigtext:text-left bigtext:whitespace-normal"
                  loading={busy === "all"}
                  onClick={() => void signOut("")}
                  variant="ghost"
                >
                  Sign out the other {others}
                </Button>
              ) : null}
            </li>
          ) : null}
          <Said trouble={trouble} />
        </ul>
      }
    />
  );
}
