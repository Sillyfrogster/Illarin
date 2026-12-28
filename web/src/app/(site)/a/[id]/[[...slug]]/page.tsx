import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { Beacon } from "@/components/layout/Beacon";
import { DiscordCard } from "@/components/layout/DiscordCard";
import {
  heldBy,
  missingFrom,
  partNames,
} from "@/components/owner/edit-contents";
import { OwnerProvider } from "@/components/owner/owner-context";
import { notesIn } from "@/components/owner/save-part";
import { ADULT_COOKIE, answerIn, coverOnly, isSearchEngine } from "@/lib/age";
import {
  fetchProfile,
  fetchWork,
  fetchWorkConnectedApps,
  fetchWorks,
  type WorkDetail,
} from "@/lib/api/query";
import { DraftedChangesProvider } from "@/lib/drafted-changes";
import { ownSession } from "@/lib/own-session";
import { setupsWith } from "@/lib/setup-view";
import { metadataFor } from "@/lib/site-metadata";
import { workMetadata, workStructuredData } from "@/lib/work-metadata";
import { canSendWork } from "@/lib/work-send";
import { isWorkId, workRedirect } from "@/lib/work-url";
import { CharacterPage } from "./CharacterPage";
import { ExtensionPage } from "./ExtensionPage";
import { ForAdults } from "./ForAdults";
import { LorebookPage } from "./LorebookPage";
import { PackPage } from "./PackPage";
import { PresetPage } from "./PresetPage";
import { ThemePage } from "./ThemePage";

const loadWork = cache(async (id: string): Promise<WorkDetail | null> => {
  if (!isWorkId(id)) return null;
  const cookie = (await cookies()).toString();
  return fetchWork(id, cookie);
});

// a visitor's answer is kept by their browser, and an account has already said
async function ageAnswer(work: WorkDetail) {
  if (!work.isNsfw || work.isOwner || work.takedown) return "yes";
  if (isSearchEngine((await headers()).get("user-agent") ?? "")) return "yes";
  const kept = answerIn((await cookies()).get(ADULT_COOKIE)?.value);
  return kept !== "yes" && (await ownSession())?.user ? "yes" : kept;
}

export async function generateMetadata({
  params,
}: PageProps<"/a/[id]/[[...slug]]">): Promise<Metadata> {
  return metadataFor(loadWork((await params).id), workMetadata);
}

export default async function WorkPage({
  params,
  searchParams,
}: PageProps<"/a/[id]/[[...slug]]">) {
  const { id, slug } = await params;
  const published = await loadWork(id);
  if (!published) notFound();

  const canonical = workRedirect({ id, slug }, published);
  if (canonical && !published.isOwner) redirect(canonical);

  const work = published.isOwner
    ? await fetchWork(id, (await cookies()).toString(), true)
    : published;
  if (!work) notFound();

  const answer = await ageAnswer(work);
  if (answer === "no") return <ForAdults id={work.id} type={work.type} />;
  const asksAge = answer === undefined;

  const cookie = (await cookies()).toString();
  const [connectedApps, creator] = await Promise.all([
    canSendWork(work) ? fetchWorkConnectedApps(work.id, cookie) : [],
    fetchProfile(work.creator, cookie).catch(() => null),
  ]);
  const asked = await searchParams;
  const others = await fetchWorks({ creator: work.creator, limit: 8 }, cookie)
    .then((page) => page.items.filter((one) => one.id !== work.id))
    .catch(() => []);
  const used = await setupsWith(work.id, cookie).catch(() => ({
    off: false,
    setups: [],
  }));
  const parts = {
    asksAge,
    connectedApps,
    creator,
    others,
    used,
    work: asksAge ? coverOnly(work) : work,
  };
  const Page = {
    character: CharacterPage,
    extension: ExtensionPage,
    lorebook: LorebookPage,
    pack: PackPage,
    preset: PresetPage,
    theme: ThemePage,
  }[work.type];
  const facts = workStructuredData(work);
  const page = (
    <>
      <DiscordCard page={`/a/${work.id}`} />
      {facts ? <script type="application/ld+json">{facts}</script> : null}
      <Page {...parts} asked={asked} />
      {work.isOwner || asksAge ? null : (
        <Beacon path={`/v1/works/${work.id}/views`} />
      )}
    </>
  );
  if (!work.isOwner) return page;
  return (
    <DraftedChangesProvider
      key={work.id}
      version={work.draftedChangesVersion}
      workId={work.id}
    >
      <OwnerProvider
        held={heldBy(work)}
        missing={missingFrom(work)}
        named={partNames(work)}
        notes={notesIn(work)}
        work={{ ...work, parts: {} }}
      >
        {page}
      </OwnerProvider>
    </DraftedChangesProvider>
  );
}
