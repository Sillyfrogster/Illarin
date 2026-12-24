"use client";

import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { motion, useReducedMotion } from "framer-motion";
import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { cn, focusRing } from "@/lib/cn";
import {
  applyThemePreference,
  readThemePreference,
  type ThemePreference,
} from "@/lib/theme";

export const APPEARANCES = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

/** AppearanceChoices is the account menu's row for light, dark or the system's theme; picking one keeps the menu open. */
export function AppearanceChoices() {
  const [preference, setPreference] =
    useState<ThemePreference>(readThemePreference);
  const still = useReducedMotion();

  return (
    <DropdownMenuPrimitive.RadioGroup
      aria-label="Appearance"
      className="grid grid-cols-3 gap-0.5 rounded-control bg-inset p-0.5"
      onValueChange={(value) => {
        const next = value as ThemePreference;
        setPreference(next);
        applyThemePreference(next);
      }}
      value={preference}
    >
      {APPEARANCES.map(({ value, label, Icon }) => (
        <DropdownMenuPrimitive.RadioItem
          className={cn(
            "relative isolate flex h-segment cursor-pointer items-center justify-center gap-1.5 rounded-chip text-ui text-mute transition-colors duration-80 outline-none select-none data-highlighted:text-ink data-[state=checked]:font-medium data-[state=checked]:text-ink [&_svg]:size-4",
            focusRing,
          )}
          key={value}
          onSelect={(event) => event.preventDefault()}
          value={value}
        >
          {preference === value ? (
            <motion.span
              aria-hidden="true"
              className="absolute inset-0 -z-1 rounded-chip bg-fill-hover"
              layoutId="appearance-here"
              transition={
                still
                  ? { duration: 0 }
                  : { type: "spring", duration: 0.36, bounce: 0.16 }
              }
            />
          ) : null}
          <Icon aria-hidden="true" />
          {label}
        </DropdownMenuPrimitive.RadioItem>
      ))}
    </DropdownMenuPrimitive.RadioGroup>
  );
}
