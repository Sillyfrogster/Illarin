"use client";

import { Button } from "@/components/ui/button";
import { applyThemePreference } from "@/lib/theme";
import { useThemePreference } from "@/lib/use-theme-preference";
import { APPEARANCES } from "./AppearanceChoices";

export function FooterAppearance() {
  const preference = useThemePreference();
  return (
    <fieldset className="-mr-2.5 flex flex-wrap border-0 p-0">
      <legend className="sr-only">Appearance</legend>
      {APPEARANCES.map(({ Icon, label, value }) => (
        <Button
          aria-label={label}
          aria-pressed={preference === value}
          className="aria-pressed:text-accent"
          key={value}
          onClick={() => applyThemePreference(value)}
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
