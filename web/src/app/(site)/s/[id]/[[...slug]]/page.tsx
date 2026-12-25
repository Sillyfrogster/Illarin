import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { CreatorLine } from "@/app/(site)/a/[id]/[[...slug]]/card/CreatorLine";
import { SetupFrame } from "@/components/setup/SetupFrame";
import { fetchProfile } from "@/lib/api/query";
import { whoAsks } from "@/lib/setup-store";
import { showSetup } from "@/lib/setup-view";
import { setupHref, setupName } from "@/lib/setups";
import { metadataFor, pageMetadata } from "@/lib/site-metadata";

const loadSetup = cache(async (id: string) =>
  showSetup(id, (await cookies()).toString(), await whoAsks()),
);

export async function generateMetadata({
  params,
}: PageProps<"/s/[id]/[[...slug]]">): Promise<Metadata> {
  return metadataFor(loadSetup((await params).id), (setup) => ({
    ...pageMetadata(
      setupName(setup.name),
      `A setup by ${setup.maker}: ${setup.items.flatMap((one) => one.shown?.name ?? []).join(", ")}`,
    ),
    robots: setup.place === "listed" ? undefined : { index: false },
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
    <SetupFrame
      creator={<CreatorLine handle={setup.maker} profile={maker} />}
      key={setup.id}
      opened={asked.edit !== undefined}
      setup={setup}
    />
  );
}
