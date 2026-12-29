"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  applyThemePreference,
  readThemePreference,
  type ThemePreference,
} from "@/lib/theme";
import { APPEARANCES } from "./AppearanceChoices";

export function FooterAppearance() {
  const [preference, setPreference] = useState<ThemePreference>();
  useEffect(() => setPreference(readThemePreference()), []);
  return (
    <fieldset className="-mr-2.5 flex flex-wrap border-0 p-0">
      <legend className="sr-only">Appearance</legend>
      {APPEARANCES.map(({ Icon, label, value }) => (
        <Button
          aria-label={label}
          aria-pressed={preference === value}
          className="aria-pressed:text-accent"
          key={value}
          onClick={() => {
            setPreference(value);
            applyThemePreference(value);
          }}
          size="icon"
          title={label}
          variant="ghost"
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
    </fieldset>
  );
}
