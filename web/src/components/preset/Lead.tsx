"use client";

import { FIELD, Group } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { TwinLink, TwinOption, useTwin } from "@/components/work-page/Twin";
import { usePreset } from "./preset-context";

export function Lead() {
  const { theme } = usePage();
  const twin = useTwin(usePreset().twins);
  const models = theme.models?.trim();
  if (!twin && !models) return null;
  return (
    <div className="grid gap-1.5 text-ink/75">
      {models ? (
        <p>
          Works best with <span className="text-ink">{models}</span>
        </p>
      ) : null}
      {twin ? <TwinLink twin={twin} /> : null}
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
      <TwinOption name="Same preset for another app" twins={twins} />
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
