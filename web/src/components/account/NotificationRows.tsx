"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  notificationKeys,
  readStoppedNotifications,
  stopNotifications,
} from "@/lib/api/notifications";
import { RowAction, SettingsRow, SettingsSection } from "./SettingsRow";

export function NotificationRows({ handle }: { handle: string }) {
  const queryClient = useQueryClient();
  const queryKey = notificationKeys.stopped(handle);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const stopped = useQuery({
    queryFn: ({ signal }) => readStoppedNotifications(signal),
    queryKey,
  });
  const off = stopped.data?.includes("work_recommended") ?? false;

  async function change() {
    setSaving(true);
    const { error } = await stopNotifications("work_recommended", !off);
    if (!error) await queryClient.invalidateQueries({ queryKey });
    setFailed(Boolean(error));
    setSaving(false);
  }

  return (
    <SettingsSection id="notifications" title="Notifications">
      <SettingsRow
        action={
          stopped.isError ? (
            <RowAction
              about="Recommendations"
              onClick={() => void stopped.refetch()}
            >
              Try again
            </RowAction>
          ) : stopped.data ? (
            <RowAction
              about="Recommendations"
              loading={saving}
              onClick={() => void change()}
            >
              {off ? "Turn on" : "Turn off"}
            </RowAction>
          ) : undefined
        }
        label="Recommendations"
        note={
          failed ? (
            <span className="text-stop" role="alert">
              That wasn’t saved. Try again.
            </span>
          ) : undefined
        }
        value={
          stopped.isError
            ? "This didn’t load."
            : off
              ? "You don’t hear when someone recommends your work."
              : "You hear when someone recommends your work."
        }
      />
    </SettingsSection>
  );
}
