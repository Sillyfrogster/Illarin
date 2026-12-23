import Link from "next/link";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { CharacterFrame } from "@/components/character/CharacterFrame";
import { Section } from "@/components/character/Section";
import { Regex } from "@/components/reading/Regex";
import type {
  BrowseWork,
  Profile,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import { characterView, tokenCount } from "@/lib/character-view";
import { readCover } from "@/lib/cover-tones";
import { plainLook } from "@/lib/dress";
import { type Asked, startingTheme } from "@/lib/page-theme";
import { canSendWork } from "@/lib/work-send";
import { TYPE_LABELS } from "@/lib/work-types";
import { prose, scripts, stageView } from "@/lib/work-view";
import { CreatorLine } from "./card/CreatorLine";
import { CardStage } from "./card/stage";
import { VersionTimeline } from "./card/VersionTimeline";
import { FollowControl } from "./follow/FollowControl";
import { WorkFollowProvider } from "./follow/state";
import { Get, GetInBar, GetProvider } from "./Get";
import { GetWork } from "./GetWork";
import { TakedownNotice } from "./TakedownNotice";

const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
});
const COUNT = new Intl.NumberFormat("en-US");
const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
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

export async function CharacterPage({
  connectedApps,
  creator,
  others,
  asked,
  kept,
  work,
}: {
  connectedApps: WorkConnectedApp[];
  creator: Profile | null;
  others: BrowseWork[];
  asked: Asked;
  kept?: string;
  work: WorkDetail;
}) {
  const cover = work.media.find((one) => one.isCover);
  const { focus, tones } = cover
    ? await readCover(cover.thumbUrl)
    : {
        focus: undefined,
        tones: [{ hue: plainLook(work.id).hue, chroma: 0.12 }],
      };
  const view = { ...stageView(work, tones), focus };
  const character = characterView(work);
  const regex = scripts(work);
  const creatorName = creator?.displayName || work.creator;
  const updated = new Date(work.latestVersion?.recordedAt ?? work.createdAt);
  return (
    <WorkFollowProvider
      initial={work.follow}
      typeName="character"
      workId={work.id}
    >
      <CardStage recorded={Boolean(work.latestVersion)} workId={work.id}>
        <GetProvider
          connectedApps={connectedApps}
          sendable={canSendWork(work)}
          typeLabel="character"
          work={work}
        >
          <CharacterFrame
            actions={
              work.takedown ? (
                <TakedownNotice takedown={work.takedown} />
              ) : (
                <Get aside={<FollowControl />} />
              )
            }
            character={character}
            creator={<CreatorLine handle={work.creator} profile={creator} />}
            facts={[
              {
                label: "Downloads",
                value: COMPACT.format(work.downloadCount + work.sendCount),
              },
              ...(character.openings.length
                ? [
                    {
                      label:
                        character.openings.length > 1
                          ? "Greetings"
                          : "Greeting",
                      value: COUNT.format(character.openings.length),
                      to: "greetings",
                    },
                  ]
                : []),
              ...(character.lore.length
                ? [
                    {
                      label:
                        character.lore.length > 1
                          ? "Lorebook entries"
                          : "Lorebook entry",
                      value: COUNT.format(character.lore.length),
                      to: "lorebook",
                    },
                  ]
                : []),
              {
                label: "Tokens",
                value: COMPACT.format(tokens(work)),
                to: "card",
              },
              { label: "Updated", value: DAY.format(updated) },
            ]}
            more={
              others.length ? (
                <Section
                  action={
                    <Link
                      className="text-ui font-semibold text-accent hover:underline"
                      href={`/@${work.creator}`}
                    >
                      See all
                    </Link>
                  }
                  id="more"
                  title={`More from ${creatorName}`}
                >
                  <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-9 p-0 @2xl:grid-cols-3 @4xl:grid-cols-6 @max-4xl:[&>li:nth-child(n+5)]:hidden">
                    {others.slice(0, 6).map((one) => (
                      <BrowseCard
                        byline={false}
                        key={one.id}
                        mixed
                        preference={work.nsfwPreference}
                        work={one}
                      />
                    ))}
                  </ul>
                </Section>
              ) : null
            }
            end={
              <>
                {regex.length ? (
                  <Section id="regex" title="Regex scripts">
                    <Regex scripts={regex} />
                  </Section>
                ) : null}
                {work.latestVersion && work.latestVersion.number > 1 ? (
                  <Section id="versions" title="Versions">
                    <VersionTimeline
                      download={
                        <GetWork
                          connectedApps={connectedApps}
                          primary={false}
                          sendable={canSendWork(work)}
                          typeLabel="character"
                          work={work}
                        />
                      }
                      typeLabel={TYPE_LABELS[work.type]}
                      typeName="character"
                      work={work}
                    />
                  </Section>
                ) : null}
              </>
            }
            inBar={work.takedown ? null : <GetInBar />}
            start={startingTheme(asked, kept)}
            view={view}
          />
        </GetProvider>
      </CardStage>
    </WorkFollowProvider>
  );
}
