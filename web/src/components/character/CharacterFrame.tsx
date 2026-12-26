"use client";

import { useMemo } from "react";
import { Gallery } from "@/components/work-page/Gallery";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import type { CharacterView } from "@/lib/character-view";
import { Card } from "./Card";
import { CharacterProvider } from "./character-context";
import { GreetingPictures } from "./GreetingPictures";
import { Greetings } from "./Greetings";
import { Lorebook } from "./Lorebook";
import { Scripts } from "./Scripts";

function partsOf({ chapters, notes, turns }: CharacterView): Parts {
  const parts = new Map(
    chapters.map((one) => [one.id.replace(/-\d+$/, ""), one.part]),
  );
  if (turns.length) parts.set("example_dialogue", "Example dialogue");
  if (notes.length > 20) parts.set("notes", "Creator’s notes");
  return {
    title: "Parts of the character",
    all: [...parts].map(([id, label]) => ({ id, label })),
  };
}

export function CharacterFrame({
  character,
  ...frame
}: FrameParts & { character: CharacterView }) {
  const pictures = frame.view.pictures.length;
  const built = useMemo(() => {
    const { blank, chapters, lore, notes, openings, scripts } = character;
    const written = chapters.length > 0 || notes.length > 0;
    const card: Built[] =
      written || blank.length
        ? [{ id: "card", label: "Character", Draw: Card, unlisted: !written }]
        : [];
    const gallery =
      pictures > 1 ? [{ id: "gallery", label: "Gallery", Draw: Gallery }] : [];
    const lorebook = lore.length
      ? [{ id: "lorebook", label: "Lorebook", Draw: Lorebook }]
      : [];
    const regex = scripts.length
      ? [{ id: "regex", label: "Regex scripts", Draw: Scripts }]
      : [];
    const last = (list: Built[]) => list.map((one) => ({ ...one, last: true }));
    const greetings: Built = {
      id: "greetings",
      label: "Greetings",
      Draw: Greetings,
      Options: GreetingPictures,
      unlisted: !openings.length,
    };
    if (!openings.length)
      return [...card, greetings, ...lorebook, ...last([...gallery, ...regex])];
    return [...card, greetings, ...gallery, ...last([...lorebook, ...regex])];
  }, [character, pictures]);
  const parts = useMemo(() => partsOf(character), [character]);
  return (
    <CharacterProvider value={character}>
      <PageFrame {...frame} built={built} content={character} parts={parts} />
    </CharacterProvider>
  );
}
