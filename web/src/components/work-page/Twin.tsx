"use client";

import Link from "next/link";
import { cn, focusRing } from "@/lib/cn";
import { FIELD, Group } from "./Customize";
import { usePage } from "./page-context";

export type Twin = { app: string; id: string; name: string };

export function useTwin(twins: Twin[]) {
  const { theme } = usePage();
  return twins.find((one) => one.id === theme.twin);
}

export function TwinLink({ twin }: { twin: Twin }) {
  return (
    <p>
      Also made for{" "}
      <Link
        className={cn(
          "rounded-chip text-ink underline decoration-ink/25 underline-offset-4 hover:text-accent hover:decoration-accent",
          focusRing,
        )}
        href={`/a/${twin.id}`}
      >
        {twin.app}
      </Link>
    </p>
  );
}

export function TwinOption({ name, twins }: { name: string; twins: Twin[] }) {
  const { change, theme } = usePage();
  if (!twins.length) return null;
  return (
    <Group name={name}>
      <select
        aria-label={name}
        className={cn(FIELD, "cursor-pointer")}
        onChange={(event) => change({ twin: event.target.value || undefined })}
        value={theme.twin ?? ""}
      >
        <option value="">None</option>
        {twins.map((one) => (
          <option key={one.id} value={one.id}>
            {one.name} ({one.app})
          </option>
        ))}
      </select>
    </Group>
  );
}
