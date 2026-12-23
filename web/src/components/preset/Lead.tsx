"use client";

import Link from "next/link";
import { FIELD, Group } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { usePreset } from "./preset-context";

export function Lead() {
  const { theme } = usePage();
  const { twins } = usePreset();
  const twin = twins.find((one) => one.id === theme.twin);
  const models = theme.models?.trim();
  if (!twin && !models) return null;
  return (
    <div className="grid gap-1.5 text-ink/75">
      {models ? (
        <p>
          Works best with <span className="text-ink">{models}</span>
        </p>
      ) : null}
      {twin ? (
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
      ) : null}
    </div>
  );
}

export function LeadOptions() {
  const { change, theme } = usePage();
  const { twins } = usePreset();
  return (
    <>
      <Group name="Best models">
        <input
          aria-label="Best models"
          className={FIELD}
          onChange={(event) => change({ models: event.target.value })}
          placeholder="The models it works best with"
          value={theme.models ?? ""}
        />
      </Group>
      {twins.length ? (
        <Group name="Same preset for another app">
          <select
            aria-label="Same preset for another app"
            className={cn(FIELD, "cursor-pointer")}
            onChange={(event) =>
              change({ twin: event.target.value || undefined })
            }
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
      ) : null}
    </>
  );
}

export function SampleReply() {
  const { change, theme } = usePage();
  return (
    <>
      <p className="text-ui text-mute">
        Paste a reply this preset wrote. Your regex scripts are applied to it.
      </p>
      <textarea
        aria-label="Sample reply"
        className={FIELD}
        onChange={(event) => change({ reply: event.target.value })}
        placeholder="Sample reply"
        rows={9}
        value={theme.reply ?? ""}
      />
    </>
  );
}
