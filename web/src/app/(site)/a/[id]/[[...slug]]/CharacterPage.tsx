import { CharacterFrame } from "@/components/character/CharacterFrame";
import type { WorkDetail } from "@/lib/api/query";
import type { ImageSetContent } from "@/lib/api/shapes";
import {
  type CharacterLook,
  chaptersIn,
  characterView,
} from "@/lib/character-view";
import { readCover } from "@/lib/cover-tones";
import { COMPACT, tokenCount } from "@/lib/page-view";
import {
  element,
  fill,
  firstLine,
  openings as greetingsOf,
  pictureOf,
  prose,
  shortName,
} from "@/lib/work-view";
import { COUNT, WorkPageParts, type WorkPageProps } from "./WorkPageParts";

const SENT = [
  "description",
  "personality",
  "scenario",
  "system_prompt",
  "post_history_instructions",
];

function tokens(work: WorkDetail, own: Record<string, string> = {}): number {
  const letters = SENT.reduce(
    (sum, role) => sum + (own[role] ?? prose(work, role)).length,
    0,
  );
  return tokenCount(letters);
}

async function looksOf(work: WorkDetail): Promise<CharacterLook[]> {
  const held = element(work, "looks")?.content as ImageSetContent | undefined;
  const greetings = greetingsOf(work);
  const read = (held?.images ?? []).map(async (one, at) => {
    const file = work.media.find(({ id }) => id === one.mediaId);
    if (!file || !one.id) return [];
    const { description, personality, scenario } = one.look ?? {};
    const texts: Record<string, string> = {
      ...(description && { description }),
      ...(personality && { personality }),
      ...(scenario && { scenario }),
    };
    const greeting = greetings.find(({ id }) => id === one.look?.greeting);
    const text = scenario || personality || description || "";
    return [
      {
        id: one.id,
        name: one.name || `Look ${at + 2}`,
        picture: pictureOf(file),
        focus: (await readCover(file.thumbUrl)).focus,
        greeting: greeting?.id,
        line: firstLine(greeting?.text ?? fill(text, shortName(work.name))),
        roles: Object.keys(texts),
        chapters: chaptersIn(work, texts),
        tokens: tokens(work, texts),
      },
    ];
  });
  return (await Promise.all(read)).flat();
}

export async function CharacterPage(page: WorkPageProps) {
  const { work } = page;
  const looks = page.asksAge ? [] : await looksOf(work);
  const character = characterView(work);
  const { lore, openings } = character;
  return (
    <WorkPageParts
      {...page}
      looks={looks.map(({ id, name }) => ({ id, name }))}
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
      {(frame) => (
        <CharacterFrame {...frame} character={character} looks={looks} />
      )}
    </WorkPageParts>
  );
}
