"use client";

import { Section } from "@/components/work-page/Section";
import { usePreset } from "./preset-context";

export function Settings() {
  const { settings } = usePreset();
  return (
    <Section id="settings" title="Settings">
      <dl className="m-0 flex flex-wrap gap-x-[clamp(2rem,5cqw,4rem)] gap-y-6">
        {settings.map((one) => (
          <div className="flex flex-col-reverse gap-1" key={one.name}>
            <dt className="text-ui text-mute">{one.name}</dt>
            <dd className="fact-value m-0 font-semibold text-ink tabular-nums">
              {one.value}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
