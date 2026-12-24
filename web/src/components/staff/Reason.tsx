"use client";

import type { LucideIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";

export const Deeds = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-2 gap-2">{children}</div>
);

export function Deed({
  children,
  icon: Icon,
  onClick,
  variant = "secondary",
}: {
  children: ReactNode;
  icon: LucideIcon;
  onClick: () => void;
  variant?: "primary" | "secondary";
}) {
  return (
    <Button className="justify-start" onClick={onClick} variant={variant}>
      <Icon aria-hidden="true" />
      {children}
    </Button>
  );
}

export function Reason({
  action,
  children,
  hint,
  label,
  onCancel,
  onReason,
  start = "",
  stop = false,
}: {
  action: string;
  children?: ReactNode;
  hint?: string;
  label: string;
  onCancel: () => void;
  onReason: (why: string) => void;
  start?: string;
  stop?: boolean;
}) {
  const [why, setWhy] = useState(start ? `${start} ` : "");
  const [trouble, setTrouble] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!why.trim()) return setTrouble("Write a reason first.");
    onReason(why.trim());
  }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      {children}
      <Field hint={hint} label={label} trouble={trouble}>
        <Textarea
          autoFocus
          maxLength={500}
          onChange={(event) => {
            setWhy(event.target.value);
            setTrouble("");
          }}
          onFocus={(event) => {
            const end = event.target.value.length;
            event.target.setSelectionRange(end, end);
          }}
          rows={3}
          value={why}
        />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" variant={stop ? "stop" : "primary"}>
          {action}
        </Button>
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
