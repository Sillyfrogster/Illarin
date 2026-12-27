"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ask } from "@/components/account/request";
import {
  RowAction,
  SettingsRow,
  SettingsSection,
} from "@/components/account/SettingsRow";
import type { OwnSupport, SaveSupportRequest } from "@/lib/api/shapes";
import { fetchOwnSupport, monthsOf } from "@/lib/support";
import { NameChoice } from "./Choices";
import { SupportButterfly } from "./SupportButterfly";

const OWN = ["account", "support"] as const;

export function SupportRows() {
  const client = useQueryClient();
  const {
    data: own,
    isError,
    refetch,
  } = useQuery({
    queryFn: fetchOwnSupport,
    queryKey: OWN,
    retry: 1,
  });
  const [failed, setFailed] = useState<keyof SaveSupportRequest>();
  const shown = Boolean(own?.months);
  useEffect(() => {
    if (shown && window.location.hash === "#support")
      document.getElementById("support")?.scrollIntoView();
  }, [shown]);
  if (isError && !own)
    return (
      <SettingsSection id="support" title="Supporting Illarin">
        <SettingsRow
          action={
            <RowAction about="Your support" onClick={() => void refetch()}>
              Try again
            </RowAction>
          }
          label="Your support"
          value="This didn’t load."
        />
      </SettingsSection>
    );
  if (!own?.months) return null;

  async function save(changed: Partial<SaveSupportRequest>) {
    const before = client.getQueryData<OwnSupport>(OWN);
    if (!before) return;
    const next = { ...before, ...changed };
    client.setQueryData(OWN, next);
    const { trouble } = await ask("PUT", "/v1/account/support", {
      named: next.named,
      nameStyle: next.nameStyle,
    } satisfies SaveSupportRequest);
    setFailed(
      trouble ? (Object.keys(changed)[0] as keyof typeof changed) : undefined,
    );
    if (trouble) client.setQueryData(OWN, before);
  }

  const unsaved = (what: keyof SaveSupportRequest) =>
    failed === what ? (
      <span className="text-stop" role="alert">
        That wasn’t saved. Try again.
      </span>
    ) : undefined;

  return (
    <SettingsSection id="support" title="Supporting Illarin">
      <SettingsRow
        label="Your butterfly"
        value={
          <>
            <SupportButterfly className="w-9" months={own.months} />
            {monthsOf(own.months)}
          </>
        }
      />
      {own.active ? (
        <>
          <SettingsRow
            label="Your name"
            note={unsaved("nameStyle")}
            value={
              <div className="w-full max-w-md py-1">
                <NameChoice
                  onChange={(nameStyle) => void save({ nameStyle })}
                  value={own.nameStyle}
                />
              </div>
            }
          />
          <SettingsRow
            action={
              <RowAction
                about="Support page"
                onClick={() => void save({ named: !own.named })}
              >
                {own.named ? "Leave me off" : "Show my name"}
              </RowAction>
            }
            label="Support page"
            note={unsaved("named")}
            value={
              own.named
                ? "You’re named with the supporters."
                : "You’re counted without your name."
            }
          />
        </>
      ) : null}
    </SettingsSection>
  );
}
