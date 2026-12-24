"use client";

import { useState } from "react";
import { CheckboxRow } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import { Reason } from "./Reason";

const LENGTHS = [
  { label: "1 day", value: "1" },
  { label: "7 days", value: "7" },
  { label: "30 days", value: "30" },
  { label: "Until ended", value: "0" },
] as const;

export function Suspend({
  handle,
  onCancel,
  onSuspend,
  start,
}: {
  handle: string;
  onCancel: () => void;
  onSuspend: (why: string, days: number) => void;
  start?: string;
}) {
  const [days, setDays] = useState<(typeof LENGTHS)[number]["value"]>("7");
  return (
    <Reason
      action={`Suspend ${handle}`}
      hint="They can sign in to read this, download their data or delete their account. Their works stay up."
      label={`What ${handle} will read`}
      onCancel={onCancel}
      onReason={(why) => onSuspend(why, Number(days))}
      start={start}
      stop
    >
      <Segmented
        aria-label="For how long"
        className="flex-wrap justify-self-start"
        onValueChange={setDays}
        options={LENGTHS}
        value={days}
      />
    </Reason>
  );
}

export function Close({
  handle,
  onCancel,
  onClose,
}: {
  handle: string;
  onCancel: () => void;
  onClose: (why: string, noCopy: boolean) => void;
}) {
  const [minors, setMinors] = useState(false);
  return (
    <Reason
      action={`Close ${handle}’s account`}
      hint="Their profile and works disappear now. You have 30 days to undo it, then everything is erased. Their email address and Discord can’t sign up again."
      label={`What ${handle} will read`}
      onCancel={onCancel}
      onReason={(why) => onClose(why, minors)}
      stop
    >
      <CheckboxRow
        checked={minors}
        hint="They can’t download a copy of their data."
        label="Closed over sexual content involving minors"
        onCheckedChange={setMinors}
      />
    </Reason>
  );
}
