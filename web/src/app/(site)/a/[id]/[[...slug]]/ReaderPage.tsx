import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { CARDS } from "@/components/browse/cards";
import { DressRoom } from "@/components/dress/DressRoom";
import { Shell } from "@/components/layout/Shell";
import { Clamp } from "@/components/reading/Clamp";
import { Contents, Tryout } from "@/components/reading/Contents";
import { Regex } from "@/components/reading/Regex";
import { RichText } from "@/components/ui/RichText";
import type {
  BrowseWork,
  Profile,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import { coverTones } from "@/lib/cover-tones";
import { DEFAULT_DRESS, plainLook } from "@/lib/dress";
import { canSendWork } from "@/lib/work-send";
import { TYPE_LABELS } from "@/lib/work-types";
import {
  entries,
  fill,
  fragments,
  groups,
  prose,
  scripts,
  shortName,
  stageView,
} from "@/lib/work-view";
import { CreatorLine } from "./card/CreatorLine";
import { CardStage } from "./card/stage";
import { VersionTimeline } from "./card/VersionTimeline";
import { ElementBody } from "./ElementBody";
import { FollowControl } from "./follow/FollowControl";
import { WorkFollowProvider } from "./follow/state";
import { GetWork } from "./GetWork";
import { TakedownNotice } from "./TakedownNotice";

const TOLD = new Set([
  "greetings",
  "example_dialogue",
  "description",
  "personality",
  "scenario",
  "creator_notes",
  "lorebook_entries",
  "prompt_fragments",
  "regex_scripts",
  "gallery",
  "expressions",
  "system_prompt",
  "post_history_instructions",
  "group_greetings",
  "prompt_nudges",
]);

function Section({
  children,
  id,
  note,
  title,
}: {
  children: ReactNode;
  id?: string;
  note?: string;
  title: string;
}) {
  return (
    <Shell as="section" className="scroll-mt-20 pt-16 lg:pt-20" id={id}>
      <h2 className="dress-name text-title text-ink">{title}</h2>
      {note ? (
        <p className="mt-1 max-w-[42rem] text-prose text-mute">{note}</p>
      ) : null}
      <div className="mt-6">{children}</div>
    </Shell>
  );
}

export async function ReaderPage({
  connectedApps,
  creator,
  others,
  work,
}: {
  connectedApps: WorkConnectedApp[];
  creator: Profile | null;
  others: BrowseWork[];
  work: WorkDetail;
}) {
  const typeName = TYPE_LABELS[work.type].toLowerCase();
  const cover = work.media.find((one) => one.isCover);
  const plain = plainLook(work.id);
  const view = stageView(
    work,
    cover
      ? await coverTones(cover.thumbUrl)
      : [{ hue: plain.hue, chroma: 0.12 }],
  );
  const name = shortName(work.name);
  const sendable = canSendWork(work);
  const get = (primary: boolean) => (
    <GetWork
      aside={primary ? <FollowControl /> : undefined}
      connectedApps={connectedApps}
      primary={primary}
      sendable={sendable}
      typeLabel={typeName}
      work={work}
    />
  );
  const book = groups(entries(work), "Entries");
  const all = fragments(work);
  const readme = all
    .find((one) => /read ?me/i.test(one.name ?? ""))
    ?.text.replace(/\{\{\/\/|\}\}\s*$/g, "")
    .trim();
  const prompts = groups(
    all.filter((one) => !/read ?me/i.test(one.name ?? "")),
    "Prompts",
  );
  const regex = scripts(work);
  const notes = prose(work, "creator_notes");
  const how = notes || readme || "";
  const pictures = view.pictures.filter((one) => !one.expression);
  const faces = view.pictures.filter((one) => one.expression);
  const rest = work.blocks
    .filter((block) => !block.hidden)
    .flatMap((block) =>
      block.elements
        .filter((one) => !one.isEmpty && !TOLD.has(one.role ?? ""))
        .map((one) => ({ block, one })),
    );
  const creatorName = creator?.displayName || work.creator;
  const notesPart = how ? (
    <Section
      key="notes"
      title={work.type === "preset" ? "How to use it" : `From ${creatorName}`}
    >
      <div className="max-w-[48rem] text-article text-ink/85">
        <Clamp height={380}>
          <RichText text={fill(how, name)} />
        </Clamp>
      </div>
    </Section>
  ) : null;
  const clear = !work.isNsfw || work.nsfwPreference === "shown";

  return (
    <WorkFollowProvider
      initial={work.follow}
      typeName={typeName}
      workId={work.id}
    >
      <CardStage recorded={Boolean(work.latestVersion)} workId={work.id}>
        <DressRoom
          actions={
            work.takedown ? (
              <TakedownNotice takedown={work.takedown} />
            ) : (
              get(true)
            )
          }
          creator={<CreatorLine handle={work.creator} profile={creator} />}
          initial={{
            ...DEFAULT_DRESS,
            ...(cover ? null : { pattern: plain.pattern }),
          }}
          view={view}
        >
          <div className="pb-chapter">
            {work.type === "preset" ? notesPart : null}
            {work.type === "lorebook" ? (
              <Section
                note="A lorebook tells the AI about someone or something when the chat mentions it. Write a message to see which entries this one adds."
                title="Try it"
              >
                <Tryout groups={book} />
              </Section>
            ) : null}
            {pictures.length > 1 && clear ? (
              <Section id="pictures" title="Pictures">
                <ul className="m-0 flex list-none flex-wrap gap-3 p-0 after:grow-[99]">
                  {pictures.map((one) => (
                    <li
                      className="h-44 grow overflow-hidden rounded-control bg-plane sm:h-72"
                      key={one.id}
                      style={{
                        flexBasis: `${Math.round((one.width / one.height) * 240)}px`,
                      }}
                    >
                      <a href={one.url} rel="noopener" target="_blank">
                        <Image
                          alt={`${work.name}`}
                          className="size-full object-cover"
                          height={one.height}
                          src={one.url}
                          unoptimized
                          width={one.width}
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            {faces.length && clear ? (
              <Section title="Expressions">
                <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
                  {faces.map((one) => (
                    <li
                      className="size-32 overflow-hidden rounded-control bg-plane sm:size-40"
                      key={one.id}
                    >
                      <Image
                        alt=""
                        className="size-full object-cover object-top"
                        height={one.height}
                        src={one.url}
                        unoptimized
                        width={one.width}
                      />
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            {book.length ? (
              <Section id="lorebook" title="Everything in it">
                <Contents groups={book} kind="entry" />
              </Section>
            ) : null}
            {prompts.length ? (
              <Section id="prompts" title="Prompts">
                <Contents groups={prompts} kind="prompt" />
              </Section>
            ) : null}
            {regex.length ? (
              <Section
                id="regex"
                note="These restyle or clean up replies as they arrive."
                title="What the regex does"
              >
                <Regex scripts={regex} />
              </Section>
            ) : null}
            {work.type === "preset" ? null : notesPart}
            {rest.length ? (
              <Shell
                className={
                  work.type === "preset"
                    ? "grid items-start gap-x-8 gap-y-14 pt-20 lg:grid-cols-2"
                    : "grid gap-14 pt-20"
                }
              >
                {rest.map(({ block, one }) => (
                  <ElementBody
                    blockElements={block.elements.length}
                    blockTitle={block.title}
                    element={one}
                    images={work.media}
                    isOwner={false}
                    key={one.id}
                  />
                ))}
              </Shell>
            ) : null}
            <Shell className="max-w-[44rem] pt-20 lg:mr-auto lg:ml-[max(0px,calc((100%-var(--shell))/2))]">
              <VersionTimeline
                download={get(false)}
                typeLabel={TYPE_LABELS[work.type]}
                typeName={typeName}
                work={work}
              />
            </Shell>
            {others.length ? (
              <Shell as="section" className="pt-20">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="dress-name text-title text-ink">
                    More from {creatorName}
                  </h2>
                  <Link
                    className="text-ui font-medium text-accent hover:underline"
                    href={`/@${work.creator}`}
                  >
                    See all
                  </Link>
                </div>
                <ul className={`${CARDS} mt-6`}>
                  {others.slice(0, 5).map((one) => (
                    <BrowseCard
                      byline={false}
                      key={one.id}
                      mixed
                      preference={work.nsfwPreference}
                      work={one}
                    />
                  ))}
                </ul>
              </Shell>
            ) : null}
          </div>
        </DressRoom>
      </CardStage>
    </WorkFollowProvider>
  );
}
