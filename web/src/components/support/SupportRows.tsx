"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ask } from "@/components/account/request";
import {
  RowAction,
  SettingsRow,
  SettingsSection,
} from "@/components/account/SettingsRow";
import { Button } from "@/components/ui/button";
import type {
  OwnSupport,
  PatreonStanding,
  SaveSupportRequest,
} from "@/lib/api/shapes";
import { useAuth } from "@/lib/auth";
import { keepColor } from "@/lib/site-color";
import { monthsOf, OWN_SUPPORT, PRICE, SUPPORT_PAGE } from "@/lib/support";
import { ColorChoice, NameChoice } from "./Choices";
import { SupportButterfly } from "./SupportButterfly";

const OWN = OWN_SUPPORT.queryKey;

export function SupportRows() {
  const client = useQueryClient();
  const { refresh } = useAuth();
  const { data: own, isError, refetch } = useQuery(OWN_SUPPORT);
  const [failed, setFailed] = useState<keyof SaveSupportRequest>();
  const shown = Boolean(own && (own.months || SUPPORT_PAGE));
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
  if (!own || !shown) return null;

  async function save(changed: Partial<SaveSupportRequest>) {
    const before = client.getQueryData<OwnSupport>(OWN);
    if (!before) return;
    const next = { ...before, ...changed };
    client.setQueryData(OWN, next);
    keepColor(next.siteColor);
    const { trouble } = await ask("PUT", "/v1/account/support", {
      named: next.named,
      nameStyle: next.nameStyle,
      siteColor: next.siteColor,
    } satisfies SaveSupportRequest);
    setFailed(
      trouble ? (Object.keys(changed)[0] as keyof typeof changed) : undefined,
    );
    if (trouble) {
      client.setQueryData(OWN, before);
      keepColor(before.siteColor);
    } else void refresh();
  }

  const unsaved = (what: keyof SaveSupportRequest) =>
    failed === what ? (
      <span className="text-stop" role="alert">
        That wasn’t saved. Try again.
      </span>
    ) : undefined;

  return (
    <SettingsSection id="support" title="Supporting Illarin">
      {SUPPORT_PAGE ? (
        <PatreonRow
          onDisconnected={() => client.invalidateQueries({ queryKey: OWN })}
          standing={own.patreon}
        />
      ) : null}
      {own.months ? (
        <SettingsRow
          label="Your butterfly"
          value={
            <>
              <SupportButterfly className="w-9" months={own.months} />
              {monthsOf(own.months)}
            </>
          }
        />
      ) : null}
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
            label="Illarin’s color"
            note={unsaved("siteColor") ?? "Only you see it."}
            value={
              <div className="py-1">
                <ColorChoice
                  onChange={(siteColor) => void save({ siteColor })}
                  value={own.siteColor}
                />
              </div>
            }
          />
          {SUPPORT_PAGE ? (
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
          ) : null}
        </>
      ) : null}
    </SettingsSection>
  );
}

function PatreonRow({
  onDisconnected,
  standing,
}: {
  onDisconnected: () => Promise<unknown>;
  standing: PatreonStanding;
}) {
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState("");

  async function disconnect() {
    setPending(true);
    const answer = await ask("DELETE", "/v1/account/patreon");
    setTrouble(answer.trouble?.error ?? "");
    if (!answer.trouble) await onDisconnected();
    setPending(false);
  }

  if (standing === "none")
    return (
      <SettingsRow
        action={
          <Button
            render={
              <a aria-label="Connect Patreon" href="/api/v1/auth/patreon" />
            }
            className="text-ink"
            variant="ghost"
          >
            Connect
          </Button>
        }
        label="Patreon"
        note="Connect the account you support Illarin with."
        value="Not connected"
      />
    );
  return (
    <SettingsRow
      action={
        <RowAction
          about="Patreon"
          loading={pending}
          onClick={() => void disconnect()}
        >
          Disconnect
        </RowAction>
      }
      label="Patreon"
      note={
        trouble ? (
          <span className="text-stop" role="alert">
            {trouble}
          </span>
        ) : standing === "declined" ? (
          "Your last payment didn’t go through. Check your card on Patreon."
        ) : standing === "stopped" ? (
          <>
            That account isn’t supporting Illarin.{" "}
            <Link
              className="text-accent underline-offset-4 hover:underline"
              href="/support"
            >
              Support for ${PRICE} a month
            </Link>
          </>
        ) : undefined
      }
      value="Connected"
    />
  );
}
