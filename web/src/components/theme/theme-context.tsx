"use client";

import { createContext, useContext } from "react";
import type { Twin } from "@/components/work-page/Twin";
import type { AppPicture } from "@/lib/app-pictures";
import type { ThemeView } from "@/lib/theme-view";

export type Theme = ThemeView & { shots: AppPicture[]; twins: Twin[] };

const ThemeContext = createContext<Theme | null>(null);
export const ThemeProvider = ThemeContext.Provider;

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeFrame above it");
  return theme;
}
