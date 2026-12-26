import Link from "next/link";
import type { ReactNode } from "react";
import { BrowseCard } from "@/components/browse/BrowseCard";
import {
  OwnerActions,
  OwnerInBar,
  OwnerTools,
} from "@/components/owner/OwnerActions";
import { CreatorLine } from "@/components/profile/CreatorLine";
import { UsedIn } from "@/components/setup/UsedIn";
import { WrittenPictures } from "@/components/ui/written-picture";
import { WorkMenu } from "@/components/work/WorkMenu";
import type { FrameParts } from "@/components/work-page/PageFrame";
import { Section } from "@/components/work-page/Section";
import type { Fact } from "@/components/work-page/Top";
import type {
  BrowseWork,
  Profile,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import { coverDyes } from "@/lib/cover-dyes";
import { readCover } from "@/lib/cover-tones";
import { BRAND_TONE } from "@/lib/dress";
import { installedVersionsLine } from "@/lib/installed-app-versions";
import { type Asked, startingTheme } from "@/lib/page-theme";
import type { SetupsWith } from "@/lib/setups";
import { supporter } from "@/lib/support";
import { isFrozen } from "@/lib/takedown";
import { readClaim } from "@/lib/takedown-store";
import { canSendWork } from "@/lib/work-send";
import { TYPE_LABELS } from "@/lib/work-types";
import { stageView } from "@/lib/work-view";
import { AgeQuestion } from "./AgeQuestion";
import { FollowControl } from "./follow/FollowControl";
import { WorkFollowProvider } from "./follow/state";
import { Get, GetInBar, GetProvider } from "./Get";
import { VersionTimeline } from "./history/VersionTimeline";
import { VersionsProvider } from "./history/versions";
import { TakedownNotice } from "./TakedownNotice";

const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
});
export const COUNT = new Intl.NumberFormat("en-US");
export const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export type WorkPageProps = {
  asksAge: boolean;
  connectedApps: WorkConnectedApp[];
  creator: Profile | null;
  others: BrowseWork[];
  asked: Asked;
  used: SetupsWith;
  work: WorkDetail;
};

// the buttons get the work without its contents, which can weigh megabytes
export async function WorkPageParts({
  asked,
  asksAge,
  children,
  connectedApps,
  creator,
  end,
  facts,
  others,
  used,
  work,
}: WorkPageProps & {
  children: (frame: FrameParts) => ReactNode;
  end?: ReactNode;
  facts: Fact[];
}) {
  const cover = work.media.find((one) => one.isCover);
  const { focus, tones } = cover
    ? await readCover(cover.thumbUrl)
    : { focus: undefined, tones: [BRAND_TONE] };
  const start = startingTheme(asked, work.look);
  const supports =
    process.env.NODE_ENV === "development" || Boolean(supporter(work.creator));
  const dressed = supports && (work.isOwner || start.worn !== "none");
  const dyes = dressed ? await coverDyes(cover?.thumbUrl) : undefined;
  const creatorName = creator?.displayName || work.creator;
  const updated = new Date(work.latestVersion?.recordedAt ?? work.createdAt);
  const typeName = TYPE_LABELS[work.type].toLowerCase();
  const sendable = canSendWork(work);
  const light = { ...work, blocks: [] };
  return (
    <WorkFollowProvider
      initial={work.follow}
      typeName={typeName}
      workId={work.id}
    >
      <VersionsProvider recorded={Boolean(work.latestVersion)} workId={work.id}>
        <GetProvider
          connectedApps={connectedApps}
          sendable={sendable}
          typeLabel={typeName}
          work={light}
        >
          <WrittenPictures
            held={Object.fromEntries(
              work.media.map(({ detailUrl, height, id, width }) => [
                id,
                { height, url: detailUrl, width },
              ]),
            )}
          >
            {children({
              actions: asksAge ? (
                <AgeQuestion typeName={typeName} />
              ) : work.takedown ? (
                <>
                  <TakedownNotice
                    claim={work.isOwner ? await readClaim(work.id) : undefined}
                    work={light}
                  />
                  {!work.isOwner ? null : isFrozen(work) ? (
                    <Get />
                  ) : (
                    <OwnerActions>
                      <Get aside={<OwnerTools />} />
                    </OwnerActions>
                  )}
                </>
              ) : work.isOwner ? (
                <OwnerActions>
                  <Get aside={<OwnerTools />} />
                </OwnerActions>
              ) : (
                <Get
                  aside={
                    <>
                      <FollowControl />
                      <WorkMenu work={light} />
                    </>
                  }
                />
              ),
              creator: <CreatorLine handle={work.creator} profile={creator} />,
              facts: asksAge
                ? []
                : [
                    ...(work.lifecycle === "draft"
                      ? []
                      : [
                          {
                            label: "Downloads",
                            value: COMPACT.format(work.downloadCount),
                          },
                          ...(work.viewCount === undefined
                            ? []
                            : [
                                {
                                  label: "Views, only you see this",
                                  value: COMPACT.format(work.viewCount),
                                },
                              ]),
                        ]),
                    ...facts,
                    { label: "Updated", value: DAY.format(updated) },
                  ],
              more: asksAge ? null : (
                <>
                  <UsedIn isOwner={work.isOwner} used={used} work={work.id} />
                  {others.length ? (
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
                  ) : null}
                </>
              ),
              end: asksAge ? null : (
                <>
                  {end}
                  {work.latestVersion && work.latestVersion.number > 1 ? (
                    <Section id="versions" title="Versions">
                      <VersionTimeline
                        download={
                          <>
                            <GetInBar />
                            <p className="mt-2 text-meta text-mute empty:hidden">
                              {installedVersionsLine(work)}
                            </p>
                          </>
                        }
                        typeLabel={TYPE_LABELS[work.type]}
                        typeName={typeName}
                        work={light}
                      />
                    </Section>
                  ) : null}
                </>
              ),
              inBar:
                isFrozen(work) || asksAge ? null : work.isOwner ? (
                  <OwnerInBar />
                ) : work.takedown ? null : (
                  <GetInBar />
                ),
              opened:
                work.isOwner && !isFrozen(work) && asked.edit !== undefined,
              start,
              view: {
                ...stageView(work, tones),
                asksAge,
                dyes,
                focus,
                supports,
              },
            })}
          </WrittenPictures>
        </GetProvider>
      </VersionsProvider>
    </WorkFollowProvider>
  );
}
