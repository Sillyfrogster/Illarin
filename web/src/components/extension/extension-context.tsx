"use client";

import { createContext, useContext } from "react";
import type { ExtensionView } from "@/lib/extension-view";

const ExtensionContext = createContext<ExtensionView | null>(null);
export const ExtensionProvider = ExtensionContext.Provider;

export function useExtension(): ExtensionView {
  const extension = useContext(ExtensionContext);
  if (!extension)
    throw new Error("useExtension needs an ExtensionFrame above it");
  return extension;
}
