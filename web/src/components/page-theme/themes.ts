import dynamic from "next/dynamic";
import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { TopParts } from "@/components/work-page/Top";
import { NO_COVER } from "@/lib/dyes";
import { gardenOf } from "@/lib/garden";
import type { PageTheme, Worn } from "@/lib/page-theme";
import type { FrameView } from "@/lib/work-view";

type Theme = {
  Opening: ComponentType<TopParts>;
  Glimpse: ComponentType;
  Choices?: ComponentType;
  Around?: ComponentType<{ children: ReactNode; id: string }>;
  dress?: (view: FrameView, theme: PageTheme) => CSSProperties;
  sections?: Record<string, ComponentType>;
};

const LETTERS = "var(--font-garden), var(--font-book), serif";
// mincho is a large download, so only a name written in it asks for it
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const WITH_JAPANESE =
  "var(--font-garden), var(--font-book), var(--font-mincho), serif";

const garden = () => import("./garden/page");

export const THEMES: Record<Exclude<Worn, "none">, Theme> = {
  garden: {
    Opening: dynamic(() => garden().then((all) => all.Garden)),
    Glimpse: dynamic(() =>
      import("./garden/Glimpse").then((all) => all.Glimpse),
    ),
    Choices: dynamic(() =>
      import("./garden/GardenChoices").then((all) => all.GardenChoices),
    ),
    Around: dynamic(() => garden().then((all) => all.Around)),
    dress: ({ dyes = NO_COVER, id, name }, { garden, style }) => {
      const [strong] = gardenOf(id, dyes, garden).dyes.strong;
      return {
        "--dress-family": JAPANESE.test(name) ? WITH_JAPANESE : LETTERS,
        "--dress-weight": 400,
        "--dress-size": 1.5,
        "--reading": "var(--font-book), serif",
        "--reading-size": "1.25rem",
        ...(style.accent
          ? null
          : {
              "--v-accent": `oklch(from ${strong} max(l, 0.8) min(c, 0.13) h)`,
            }),
      } as CSSProperties;
    },
    sections: {
      greetings: dynamic(() => garden().then((all) => all.Greetings)),
      lorebook: dynamic(() => garden().then((all) => all.Specimen)),
      colors: dynamic(() => garden().then((all) => all.Tints)),
      chat: dynamic(() => garden().then((all) => all.Uses)),
    },
  },
};
