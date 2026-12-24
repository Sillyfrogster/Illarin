"use client";

import { SiPatreon } from "@icons-pack/react-simple-icons";
import { useState } from "react";
import {
  RowAction,
  SettingsRow,
  SettingsSection,
} from "@/components/account/SettingsRow";
import type { NameStyle } from "@/lib/support";
import { COLORS, ColorChoice, NameChoice, useSiteColor } from "./Choices";
import { SupportButterfly } from "./SupportButterfly";

const SAMPLE = { months: 4, name: "violet" as NameStyle };

// Connect only shows the connected state, and no choice here is saved
export function SupportRows() {
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState(SAMPLE.name);
  const [color, setColor] = useState(COLORS[0]);
  useSiteColor(connected ? color : COLORS[0]);

  return (
    <SettingsSection id="support" title="Supporting Illarin">
      <SettingsRow
        action={
          <RowAction about="Patreon" onClick={() => setConnected(!connected)}>
            {connected ? "Disconnect" : "Connect"}
          </RowAction>
        }
        label="Patreon"
        note={connected ? undefined : "Connect it to get what you support for."}
        value={
          connected ? (
            <>
              <SiPatreon aria-hidden="true" className="size-4" title="" />
              Connected
            </>
          ) : (
            "Not connected"
          )
        }
      />
      {connected ? (
        <>
          <SettingsRow
            label="Your butterfly"
            value={
              <>
                <SupportButterfly className="w-9" months={SAMPLE.months} />
                {SAMPLE.months} months
              </>
            }
          />
          <SettingsRow
            label="Your name"
            value={
              <div className="w-full max-w-md py-1">
                <NameChoice onChange={setName} value={name} />
              </div>
            }
          />
          <SettingsRow
            label="Illarin’s color"
            note={<p className="pt-2">Only you see it.</p>}
            value={
              <div className="py-1.5 pl-1">
                <ColorChoice onChange={setColor} value={color} />
              </div>
            }
          />
        </>
      ) : null}
    </SettingsSection>
  );
}
