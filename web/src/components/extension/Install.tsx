"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { InputCopy } from "@/components/ui/input-copy";
import { Section } from "@/components/work-page/Section";
import { APPS } from "@/lib/apps";
import { cn, focusRing } from "@/lib/cn";
import { workHref } from "@/lib/work-url";
import { useExtension } from "./extension-context";

export function Install() {
  const { app, needs, repository } = useExtension();
  const lumiverse = app === APPS.lumiverse;
  const button = lumiverse ? "Add Extension" : "Install extension";
  return (
    <Section id="install" title="Install and update">
      <dl className="runs options">
        <Row name="From Illarin">
          {lumiverse
            ? "Send it to your linked Lumiverse. It arrives switched off, so you can look over its permissions first. When a newer version is out, the button on this page says Send update."
            : "Send it to your linked SillyTavern, or unzip the download into the third-party extensions folder."}
        </Row>
        {repository ? (
          <Row name="From GitHub">
            Open Extensions in {app}, choose {button} and paste this address.{" "}
            {app} then gets new versions from GitHub, not from this page.
            <InputCopy className="mt-4 max-w-[34rem]" value={repository} />
          </Row>
        ) : null}
        {needs.length ? (
          <Row name="Also needs">
            {needs.map((one, at) => (
              <Fragment key={one.name}>
                {at ? ", " : null}
                {one.works[0] ? (
                  <Link
                    className={cn(
                      "rounded-chip font-semibold text-accent hover:underline",
                      focusRing,
                    )}
                    href={workHref(one.works[0].id, one.works[0].name)}
                  >
                    {one.works[0].name}
                  </Link>
                ) : (
                  <span className="text-ink">{one.name}</span>
                )}
              </Fragment>
            ))}
          </Row>
        ) : null}
      </dl>
    </Section>
  );
}

function Row({ children, name }: { children: ReactNode; name: string }) {
  return (
    <div>
      <dt className="font-semibold text-ink">{name}</dt>
      <dd>
        <div className="max-w-[40rem] leading-relaxed text-ink/80">
          {children}
        </div>
      </dd>
    </div>
  );
}
