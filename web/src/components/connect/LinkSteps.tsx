"use client";

import type { ReactNode } from "react";
import { InputCopy } from "@/components/ui/input-copy";
import { Segmented } from "@/components/ui/segmented";
import {
  type LinkableApp,
  linkableLabel,
  SILLYTAVERN_EXTENSION,
} from "@/lib/linkable-apps";

const Name = ({ children }: { children: ReactNode }) => (
  <b className="font-semibold text-ink">{children}</b>
);

const STEPS: Record<LinkableApp, ReactNode[]> = {
  lumiverse: [
    <>
      In Lumiverse, open <Name>Settings</Name>, then <Name>Illarin</Name>, and
      press <Name>Link</Name>.
    </>,
    <>
      Press <Name>Open Illarin approval page</Name>. If Lumiverse has no such
      button, type the code it shows here.
    </>,
  ],
  sillytavern: [
    <>
      In SillyTavern, open <Name>Extensions</Name>, choose{" "}
      <Name>Install extension</Name> and paste this address.
      <InputCopy className="mt-2.5" value={SILLYTAVERN_EXTENSION} />
    </>,
    <>
      Open <Name>Extensions</Name> again, then <Name>Illarin</Name>, and press{" "}
      <Name>Connect</Name>.
    </>,
    <>Type the code it shows here.</>,
  ],
  other: [
    <>In your app, find Illarin in the settings and start linking.</>,
    <>If it shows a code, type it here.</>,
  ],
};

export function LinkSteps({
  app,
  apps,
  code,
  onApp,
}: {
  app: LinkableApp;
  apps: LinkableApp[];
  code?: ReactNode;
  onApp: (app: LinkableApp) => void;
}) {
  const steps = STEPS[app];
  return (
    <div className="grid gap-5">
      {apps.length > 1 ? (
        <Segmented
          aria-label="Your app"
          className="w-full"
          onValueChange={onApp}
          options={apps.map((one) => ({
            label: linkableLabel(one),
            value: one,
          }))}
          value={app}
        />
      ) : null}
      <ol className="m-0 grid list-none gap-4 p-0">
        {steps.map((step, at) => (
          <li
            className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2.5 text-ui leading-relaxed text-ink/80"
            // biome-ignore lint/suspicious/noArrayIndexKey: The steps never move.
            key={`${app}-${at}`}
          >
            <span
              aria-hidden="true"
              className="font-semibold text-accent tabular-nums"
            >
              {at + 1}
            </span>
            <div className="min-w-0">
              {step}
              {code && at === steps.length - 1 ? (
                <div className="mt-3">{code}</div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
