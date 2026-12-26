"use client";

import { TriangleAlert } from "lucide-react";
import { Choices } from "@/components/work-page/Choices";
import { Section } from "@/components/work-page/Section";
import { APPS } from "@/lib/apps";
import { useExtension } from "./extension-context";

const names = new Intl.ListFormat("en-US", { type: "conjunction" });

export function Permissions() {
  const { app, permissions, risks } = useExtension();
  if (!permissions.length)
    return (
      <Section id="permissions" title="Permissions">
        <p className="max-w-[46rem] text-article leading-relaxed text-ink/85">
          {app === APPS.sillytavern
            ? "SillyTavern has no permissions. Any extension you install can read and change everything in it, including your chats."
            : "It asks for none."}
        </p>
      </Section>
    );
  return (
    <Choices
      before={
        risks.length ? (
          <p className="mb-7 flex max-w-[46rem] gap-3.5 text-article leading-relaxed text-ink">
            <TriangleAlert
              aria-hidden="true"
              className="mt-[0.3em] size-[1.1em] shrink-0 text-stop"
            />
            <span>
              It asks to {names.format(risks)}. Allow that only if you trust its
              creator.
            </span>
          </p>
        ) : null
      }
      called="groups"
      choices={permissions}
      id="permissions"
      off="Off until you allow it"
      on="On once installed"
      title="Permissions"
    />
  );
}
