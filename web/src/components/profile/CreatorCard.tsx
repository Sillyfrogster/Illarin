"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type CSSProperties, type ReactElement, useState } from "react";
import { Wings } from "@/components/brand/Wings";
import { CreatorPortrait } from "@/components/media/CreatorPortrait";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { SupporterName } from "@/components/support/SupporterName";
import { PreviewCard } from "@/components/ui/preview-card";
import { fetchProfile, fetchWorks, type Profile } from "@/lib/api/query";
import type { Standing } from "@/lib/api/shapes";
import { cn } from "@/lib/cn";
import { useMoving } from "@/lib/moving";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";
import { FollowButton } from "./FollowButton";

const FRESH = 60_000;
const SHOWN = 4;

export function CreatorHover({
  children,
  handle,
  profile,
}: {
  children: ReactElement;
  handle: string;
  profile?: Profile | null;
}) {
  return (
    <PreviewCard
      className="w-[21.5rem]"
      content={<CreatorCard handle={handle} start={profile ?? undefined} />}
    >
      {children}
    </PreviewCard>
  );
}

const at = (place: number) => ({ "--n": place }) as CSSProperties;

export function CreatorCard({
  example = false,
  handle,
  start,
  wears,
}: {
  example?: boolean;
  handle: string;
  start?: Profile;
  wears?: Omit<Standing, "active">;
}) {
  const [changed, setChanged] = useState<Partial<Profile>>({});
  const { data } = useQuery({
    queryKey: ["profiles", handle],
    queryFn: () => fetchProfile(handle),
    enabled: !example,
    initialData: start,
    staleTime: FRESH,
  });
  const works = useQuery({
    queryKey: ["profiles", handle, "works"],
    queryFn: async () =>
      (await fetchWorks({ creator: handle, limit: 8 })).items,
    enabled: !example,
    staleTime: FRESH,
  });
  const profile = data ? { ...data, ...changed } : null;
  const banner = useMoving(profile?.banner?.movingUrl);
  const supports = wears ?? profile?.support;
  const covers = [
    ...new Map(
      [...(profile?.featured ?? []), ...(works.data ?? [])].map((one) => [
        one.id,
        one,
      ]),
    ).values(),
  ]
    .filter((one) => one.cover)
    .slice(0, SHOWN);
  const about = (profile?.biography ?? "")
    .replace(/[#*_>`~]|!?\[|\]\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return (
    <div className="creator-card">
      <div
        className={cn(
          "relative h-24 overflow-hidden",
          profile?.banner ? "bg-inset" : "bg-accent-wash",
        )}
      >
        {profile?.banner ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="creator-banner size-full object-cover"
            src={banner ?? profile.banner.url}
          />
        ) : (
          <Wings
            className="absolute -top-5 right-3 size-44 rotate-12 text-accent/20"
            motion="open"
          />
        )}
      </div>
      <div className="px-5 pb-5">
        <div className="flex items-end justify-between gap-4">
          <div className="relative -mt-9">
            <CreatorPortrait
              className="size-18 ring-4 ring-plane"
              handle={handle}
              picture={profile?.avatar}
            />
            {supports ? (
              <SupportButterfly
                className="support-perch"
                months={supports.months}
              />
            ) : null}
          </div>
          {profile && !profile.isOwner ? (
            <FollowButton
              following={profile.following ?? false}
              handle={handle}
              onChange={(following, followers) =>
                setChanged({ following, followers })
              }
            />
          ) : null}
        </div>
        <Link
          className="mt-3 block truncate text-article font-semibold text-ink hover:text-accent"
          href={`/@${handle}`}
        >
          <SupporterName style={supports?.nameStyle}>
            {profile?.displayName || handle}
          </SupporterName>
        </Link>
        <p className="truncate text-meta text-mute">
          @{handle}
          {profile
            ? ` · ${profile.works.toLocaleString("en-US")} ${profile.works === 1 ? "work" : "works"} · ${profile.followers.toLocaleString("en-US")} ${profile.followers === 1 ? "follower" : "followers"}`
            : null}
        </p>
        {about ? (
          <p className="mt-3 line-clamp-3 text-ui leading-normal text-ink/85">
            {about}
          </p>
        ) : null}
        {covers.length || works.isLoading ? (
          <ul className="m-0 mt-4 grid list-none grid-cols-4 gap-2 p-0">
            {covers.length
              ? covers.map((one, place) => (
                  <li className="creator-work" key={one.id} style={at(place)}>
                    <Link
                      aria-label={workDisplayName(one.name)}
                      className="block aspect-3/4 overflow-hidden rounded-chip bg-inset outline-none hover:brightness-115 focus-visible:ring-2 focus-visible:ring-accent"
                      href={workHref(one.id, one.name)}
                      title={workDisplayName(one.name)}
                    >
                      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                      <img
                        alt=""
                        className="size-full object-cover object-top"
                        src={one.cover?.url}
                      />
                    </Link>
                  </li>
                ))
              : Array.from({ length: SHOWN }, (_, place) => (
                  <li
                    className="aspect-3/4 rounded-chip bg-inset"
                    // biome-ignore lint/suspicious/noArrayIndexKey: Empty places hold no state.
                    key={place}
                  />
                ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
