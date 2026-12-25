import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { CreatorLine } from "@/app/(site)/a/[id]/[[...slug]]/card/CreatorLine";
import { DiscordCard } from "@/components/layout/DiscordCard";
import { SetupFrame } from "@/components/setup/SetupFrame";
import { fetchProfile } from "@/lib/api/query";
import { pictureAt, sharedMetadata } from "@/lib/link-address";
import { whoAsks } from "@/lib/setup-store";
import { showSetup } from "@/lib/setup-view";
import { setupHref, setupName } from "@/lib/setups";
import { metadataFor } from "@/lib/site-metadata";

const loadSetup = cache(async (id: string) =>
  showSetup(id, (await cookies()).toString(), await whoAsks()),
);

export async function generateMetadata({
  params,
}: PageProps<"/s/[id]/[[...slug]]">): Promise<Metadata> {
  return metadataFor(loadSetup((await params).id), (setup) => ({
    ...sharedMetadata({
      description: `Uses ${setup.items.flatMap((one) => one.shown?.name ?? []).join(", ")}.`,
      picture: pictureAt(`/s/${setup.id}`, [
        setup.name,
        setup.note,
        setup.items.map((one) => one.shown?.cover?.url),
      ]),
      title: `${setupName(setup.name)} · Setup by ${setup.maker}`,
      url: setupHref(setup.id, setup.name),
    }),
    ...(setup.place === "listed" ? {} : { robots: { index: false } }),
  }));
}

export default async function SetupRoute({
  params,
  searchParams,
}: PageProps<"/s/[id]/[[...slug]]">) {
  const { id, slug } = await params;
  const setup = await loadSetup(id);
  if (!setup) notFound();
  const asked = await searchParams;
  const canonical = setupHref(setup.id, setup.name);
  const here = slug?.length ? `/s/${id}/${slug.join("/")}` : `/s/${id}`;
  if (here !== canonical && !setup.isOwner) redirect(canonical);
  const maker = await fetchProfile(
    setup.maker,
    (await cookies()).toString(),
  ).catch(() => null);
  return (
    <>
      <DiscordCard page={`/s/${setup.id}`} />
      <SetupFrame
        creator={<CreatorLine handle={setup.maker} profile={maker} />}
        key={setup.id}
        opened={asked.edit !== undefined}
        setup={setup}
      />
    </>
  );
}
