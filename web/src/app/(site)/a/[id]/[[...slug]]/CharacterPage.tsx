import { CharacterFrame } from "@/components/character/CharacterFrame";
import { Regex } from "@/components/reading/Regex";
import { Section } from "@/components/work-page/Section";
import type { WorkDetail } from "@/lib/api/query";
import { characterView } from "@/lib/character-view";
import { tokenCount } from "@/lib/page-view";
import { prose, scripts } from "@/lib/work-view";
import {
  COMPACT,
  COUNT,
  WorkPageParts,
  type WorkPageProps,
} from "./WorkPageParts";

const SENT = [
  "description",
  "personality",
  "scenario",
  "system_prompt",
  "post_history_instructions",
];

function tokens(work: WorkDetail): number {
  const letters = SENT.reduce((sum, role) => sum + prose(work, role).length, 0);
  return tokenCount(letters);
}

export function CharacterPage(page: WorkPageProps) {
  const { work } = page;
  const character = characterView(work);
  const { lore, openings } = character;
  const regex = scripts(work);
  return (
    <WorkPageParts
      {...page}
      end={
        regex.length ? (
          <Section id="regex" title="Regex scripts">
            <Regex scripts={regex} />
          </Section>
        ) : null
      }
      facts={[
        ...(openings.length
          ? [
              {
                label: openings.length > 1 ? "Greetings" : "Greeting",
                value: COUNT.format(openings.length),
                to: "greetings",
              },
            ]
          : []),
        ...(lore.length
          ? [
              {
                label: lore.length > 1 ? "Lorebook entries" : "Lorebook entry",
                value: COUNT.format(lore.length),
                to: "lorebook",
              },
            ]
          : []),
        { label: "Tokens", value: COMPACT.format(tokens(work)), to: "card" },
      ]}
    >
      {(frame) => <CharacterFrame {...frame} character={character} />}
    </WorkPageParts>
  );
}
