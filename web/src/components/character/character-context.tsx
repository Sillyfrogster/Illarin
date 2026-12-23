"use client";

import { createContext, useContext } from "react";
import type { CharacterView } from "@/lib/character-view";

const CharacterContext = createContext<CharacterView | null>(null);
export const CharacterProvider = CharacterContext.Provider;

export function useCharacter(): CharacterView {
  const character = useContext(CharacterContext);
  if (!character)
    throw new Error("useCharacter needs a CharacterFrame above it");
  return character;
}
