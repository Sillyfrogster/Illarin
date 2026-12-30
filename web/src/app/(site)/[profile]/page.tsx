import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { DiscordCard } from "@/components/layout/DiscordCard";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import {
  fetchDeletedWorks,
  fetchProfile,
  fetchWorks,
  type Profile,
} from "@/lib/api/query";
import { buildBrowseHref, readBrowseFilters } from "@/lib/browse-url";
import { pictureAt, sharedMetadata } from "@/lib/link-address";
import { readKept } from "@/lib/page-theme";
import { profilePath, readProfileAddress } from "@/lib/profile-address";
import { lookCovers, profileTones, showcaseOf } from "@/lib/profile-view";
import { deletedSetups, setupsBy } from "@/lib/setup-view";
import { metadataFor, siteUrl } from "@/lib/site-metadata";
import { plain } from "@/lib/work-view";

const loadProfile = cache(async (segment: string) => {
  const handle = readProfileAddress(decodeURIComponent(segment));
  return handle ? fetchProfile(handle, (await cookies()).toString()) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ profile: string }>;
}): Promise<Metadata> {
  return metadataFor(loadProfile((await params).profile), profileMetadata);
}

function profileMetadata(profile: Profile): Metadata {
  const { avatar, biography, displayName, featured, handle, works } = profile;
  const covers = featured.map((one) => [one.id, one.name, one.cover?.own?.url]);
  const shown = [avatar?.url, biography, displayName, works, covers];
  return {
    ...sharedMetadata({
      description:
        plain(biography) || `Characters and other works by ${handle}.`,
      picture: pictureAt(profilePath(handle), shown),
      title: displayName ? `${displayName} (@${handle})` : `@${handle}`,
      url: profilePath(handle),
    }),
    ...(profile.restricted ? { robots: { index: false } } : {}),
  };
}

export default async function CreatorProfileListing({
  params,
  searchParams,
}: {
  params: Promise<{ profile: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile: encodedProfile } = await params;
  const requested = decodeURIComponent(encodedProfile);
  const cookie = (await cookies()).toString();
  const [asked, profile] = await Promise.all([
    searchParams,
    loadProfile(encodedProfile),
  ]);
  if (!profile) notFound();

  const filters = readBrowseFilters(asked);
  const { handle } = profile;
  if (requested !== `@${handle}`) {
    redirect(buildBrowseHref(filters, `/@${handle}`));
  }

  const narrowed = Boolean(filters.type || filters.q);
  const list = (part: typeof filters) =>
    fetchWorks({ ...part, creator: handle, limit: 24 }, cookie).catch(
      () => null,
    );
  const [all, found, deleted, goneSetups, setups] = await Promise.all([
    list({}),
    narrowed ? list(filters) : null,
    profile.isOwner ? fetchDeletedWorks(handle, cookie) : null,
    profile.isOwner ? deletedSetups(cookie).catch(() => []) : [],
    profile.restricted ? [] : setupsBy(handle, cookie).catch(() => []),
  ]);
  const showcase = await showcaseOf(profile, all?.items ?? [], cookie);
  const start = Object.keys(profile.look).length
    ? readKept(profile.look)
    : null;

  return (
    <>
      <DiscordCard page={profilePath(handle)} />
      <ProfileFrame
        address={`${siteUrl}/@${handle}`}
        deleted={deleted ?? []}
        deletedSetups={goneSetups}
        filters={filters}
        all={all}
        first={narrowed ? found : all}
        initial={profile}
        lookCovers={
          start ? await lookCovers(start, handle, showcase, cookie) : []
        }
        setups={setups}
        showcase={showcase}
        start={start}
        tones={await profileTones(profile, showcase)}
      />
    </>
  );
}
