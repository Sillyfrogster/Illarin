"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  type Notification,
  notificationKeys,
  readStoppedNotifications,
  stopNotifications,
} from "@/lib/api/notifications";
import { RowAction, SettingsRow, SettingsSection } from "./SettingsRow";

const ROWS: {
  label: string;
  off: string;
  on: string;
  type: Notification["type"];
}[] = [
  {
    label: "Recommendations",
    off: "You don’t hear when someone recommends your work.",
    on: "You hear when someone recommends your work.",
    type: "work_recommended",
  },
  {
    label: "Setups",
    off: "You don’t hear when someone uses your work in a setup.",
    on: "You hear when someone uses your work in a setup.",
    type: "work_in_setup",
  },
  {
    label: "Blog posts",
    off: "You don’t hear about new posts on the Illarin blog.",
    on: "You hear about big posts on the Illarin blog.",
    type: "post_published",
  },
];

export function NotificationRows({ handle }: { handle: string }) {
  const queryClient = useQueryClient();
  const queryKey = notificationKeys.stopped(handle);
  const [failed, setFailed] = useState("");
  const [saving, setSaving] = useState("");
  const stopped = useQuery({
    queryFn: ({ signal }) => readStoppedNotifications(signal),
    queryKey,
  });

  async function change(type: Notification["type"], stop: boolean) {
    setSaving(type);
    const { error } = await stopNotifications(type, stop);
    if (!error) await queryClient.invalidateQueries({ queryKey });
    setFailed(error ? type : "");
    setSaving("");
  }

  return (
    <SettingsSection id="notifications" title="Notifications">
      {ROWS.map(({ label, off, on, type }) => {
        const isOff = stopped.data?.includes(type) ?? false;
        return (
          <SettingsRow
            action={
              stopped.isError ? (
                <RowAction about={label} onClick={() => void stopped.refetch()}>
                  Try again
                </RowAction>
              ) : stopped.data ? (
                <RowAction
                  about={label}
                  loading={saving === type}
                  onClick={() => void change(type, !isOff)}
                >
                  {isOff ? "Turn on" : "Turn off"}
                </RowAction>
              ) : undefined
            }
            key={type}
            label={label}
            note={
              failed === type ? (
                <span className="text-stop" role="alert">
                  That wasn’t saved. Try again.
                </span>
              ) : undefined
            }
            value={stopped.isError ? "This didn’t load." : isOff ? off : on}
          />
        );
      })}
    </SettingsSection>
  );
}
