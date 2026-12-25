import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import {
  fetchDeletedWorks,
  fetchProfile,
  fetchWorks,
  type Profile,
} from "@/lib/api/query";
import { buildBrowseHref, readBrowseFilters } from "@/lib/browse-url";
import { startingTheme } from "@/lib/page-theme";
import { profilePath, readProfileAddress } from "@/lib/profile-address";
import { profileTones, showcaseOf } from "@/lib/profile-view";
import { setupsBy } from "@/lib/setup-view";
import {
  CARD_SIZE,
  metadataFor,
  pageMetadata,
  siteUrl,
} from "@/lib/site-metadata";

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
  const metadata = pageMetadata(
    profile.displayName
      ? `${profile.displayName} (@${profile.handle})`
      : `@${profile.handle}`,
    profile.biography ||
      `Characters, lorebooks, presets, themes and extensions published by ${profile.handle} on Illarin.`,
  );
  const canonical = profilePath(profile.handle);
  const card = `${canonical}/card.png`;
  return {
    ...metadata,
    alternates: { canonical },
    openGraph: {
      ...metadata.openGraph,
      url: canonical,
      images: [
        { url: card, alt: profile.displayName || profile.handle, ...CARD_SIZE },
      ],
    },
    twitter: { ...metadata.twitter, images: [card] },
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
  const jar = await cookies();
  const cookie = jar.toString();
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
  const [all, found, deleted, setups] = await Promise.all([
    list({}),
    narrowed ? list(filters) : null,
    profile.isOwner ? fetchDeletedWorks(handle, cookie) : null,
    profile.restricted
      ? []
      : setupsBy(handle, cookie, profile.isOwner ? handle : undefined),
  ]);
  const showcase = await showcaseOf(profile, all?.items ?? [], cookie);
  const kept = jar.get(`illarin-page-profile-${profile.id}`)?.value;

  return (
    <ProfileFrame
      address={`${siteUrl}/@${handle}`}
      deleted={deleted ?? []}
      filters={filters}
      all={all}
      first={narrowed ? found : all}
      initial={profile}
      setups={setups}
      showcase={showcase}
      start={kept || asked.layout ? startingTheme(asked, kept) : null}
      tones={await profileTones(profile, showcase)}
    />
  );
}
