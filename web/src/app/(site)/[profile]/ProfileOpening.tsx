"use client";

import { FollowButton } from "@/components/profile/FollowButton";
import { CopyButton } from "@/components/ui/copy-button";
import type { BrowseWork, Profile } from "@/lib/api/query";
import { portraitGround } from "@/lib/portrait-tone";
import { LinkRows } from "./IdentityCard";

const number = new Intl.NumberFormat("en-US");

export function ProfileOpening({
  address,
  onFollowChange,
  profile,
  works,
}: {
  address: string;
  onFollowChange: (following: boolean, followers: number) => void;
  profile: Profile;
  works: BrowseWork[];
}) {
  const covers = works.filter((one) => one.cover && !one.isNsfw).slice(0, 7);
  const name = profile.displayName || profile.handle;
  return (
    <header>
      <div className="relative h-52 overflow-hidden bg-plane sm:h-72">
        {profile.banner ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="size-full object-cover"
            src={profile.banner.url}
          />
        ) : (
          <div aria-hidden="true" className="flex h-full gap-1">
            {covers.map((work) => (
              // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
              <img
                alt=""
                className="h-full min-w-0 flex-1 object-cover object-[50%_20%]"
                key={work.id}
                src={work.cover?.url}
              />
            ))}
          </div>
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-t from-field via-field/20 to-field/10"
        />
      </div>
      <div className="mx-auto flex w-full max-w-(--shell) flex-wrap items-end gap-x-6 gap-y-5 px-(--gutter)">
        <span className="relative -mt-16 grid size-28 shrink-0 place-items-center overflow-hidden rounded-full ring-6 ring-field sm:size-36">
          {profile.avatar ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="size-full object-cover"
              src={profile.avatar.url}
            />
          ) : (
            <span
              aria-hidden="true"
              className={`grid size-full place-items-center text-display ${portraitGround(profile.handle)}`}
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1 basis-72 pt-3">
          <h1 className="text-display font-semibold tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
            {name}
          </h1>
          <p className="mt-1 text-ui text-mute">
            @{profile.handle}, {number.format(profile.works)}{" "}
            {profile.works === 1 ? "work" : "works"},{" "}
            {number.format(profile.followers)}{" "}
            {profile.followers === 1 ? "follower" : "followers"}
          </p>
        </div>
        <div className="grid w-64 grid-cols-2 gap-2">
          <FollowButton
            following={profile.following ?? false}
            handle={profile.handle}
            onChange={onFollowChange}
          />
          <CopyButton label="Copy this profile's address" text={address}>
            Copy link
          </CopyButton>
        </div>
        {profile.biography || profile.links.length ? (
          <div className="w-full max-w-[44rem]">
            <p className="text-article text-ink/85 [overflow-wrap:anywhere]">
              {profile.biography}
            </p>
            <LinkRows profile={profile} />
          </div>
        ) : null}
      </div>
    </header>
  );
}
