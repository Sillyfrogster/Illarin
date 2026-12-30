"use client";

import { useSyncExternalStore } from "react";
import {
  onThemeChange,
  readThemePreference,
  type ThemePreference,
} from "./theme";

export const useThemePreference = () =>
  useSyncExternalStore<ThemePreference | undefined>(
    onThemeChange,
    () => readThemePreference(),
    () => undefined,
  );
