import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { shellClasses } from "@/components/layout/Shell";
import { OwnerProvider } from "@/components/owner/owner-context";
import { notesIn } from "@/components/owner/save-notes";
import {
  fetchProfile,
  fetchWork,
  fetchWorkConnectedApps,
  fetchWorks,
  type WorkDetail,
} from "@/lib/api/query";
import { DraftedChangesProvider } from "@/lib/drafted-changes";
import { ExtensionDependenciesProvider } from "@/lib/extension-dependencies";
import { readableForMetadata } from "@/lib/site-metadata";
import { isFrozen } from "@/lib/takedown";
import { workMetadata } from "@/lib/work-metadata";
import { canSendWork } from "@/lib/work-send";
import { TYPE_LABELS } from "@/lib/work-types";
import { isWorkId, workRedirect } from "@/lib/work-url";
import { CharacterPage } from "./CharacterPage";
import { ExtensionPage } from "./ExtensionPage";
import { LorebookPage } from "./LorebookPage";
import { PackPage } from "./PackPage";
import { PresetPage } from "./PresetPage";
import { ThemePage } from "./ThemePage";
import { WorkBlocks } from "./WorkBlocks";
import { WorkHeader } from "./WorkHeader";
import { EditCanvas } from "./workspace/Altitudes";
import { ShelfRoom } from "./workspace/ShelfTargets";
import { ShelfProvider } from "./workspace/shelf";
import { WorkspaceProvider } from "./workspace/state";
import { WorkspaceSurfaces } from "./workspace/WorkspaceSurfaces";

const loadWork = cache(async (id: string): Promise<WorkDetail | null> => {
  if (!isWorkId(id)) return null;
  const cookie = (await cookies()).toString();
  return fetchWork(id, cookie);
});

export async function generateMetadata({
  params,
}: PageProps<"/a/[id]/[[...slug]]">): Promise<Metadata> {
  const work = await readableForMetadata(loadWork((await params).id));
  return work ? workMetadata(work) : { title: "Not found" };
}

export default async function WorkPage({
  params,
  searchParams,
}: PageProps<"/a/[id]/[[...slug]]">) {
  const { id, slug } = await params;
  const published = await loadWork(id);
  if (!published) notFound();

  const canonical = workRedirect({ id, slug }, published);
  if (canonical) redirect(canonical);

  const work = published.isOwner
    ? await fetchWork(id, (await cookies()).toString(), true)
    : published;
  if (!work) notFound();

  const cookie = (await cookies()).toString();
  const [connectedApps, creator] = await Promise.all([
    canSendWork(work) ? fetchWorkConnectedApps(work.id, cookie) : [],
    fetchProfile(work.creator, cookie).catch(() => null),
  ]);
  const asked = await searchParams;
  const editingContents =
    work.isOwner && !isFrozen(work) && asked.edit === "contents";
  if (!editingContents) {
    const others = await fetchWorks({ creator: work.creator, limit: 8 }, cookie)
      .then((page) => page.items.filter((one) => one.id !== work.id))
      .catch(() => []);
    const parts = { connectedApps, creator, others, work };
    const Page = {
      character: CharacterPage,
      extension: ExtensionPage,
      lorebook: LorebookPage,
      pack: PackPage,
      preset: PresetPage,
      theme: ThemePage,
    }[work.type];
    const page = <Page {...parts} asked={asked} />;
    if (!work.isOwner) return page;
    return (
      <DraftedChangesProvider
        key={work.id}
        version={work.draftedChangesVersion}
        workId={work.id}
      >
        <OwnerProvider notes={notesIn(work)} work={{ ...work, blocks: [] }}>
          {page}
        </OwnerProvider>
      </DraftedChangesProvider>
    );
  }
  const typeLabel = TYPE_LABELS[work.type];
  const isDraft = work.lifecycle === "draft";
  const sharedDate = new Date(work.createdAt).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <DraftedChangesProvider
      key={work.id}
      version={work.draftedChangesVersion}
      workId={work.id}
    >
      <WorkspaceProvider
        addableBlocks={work.addableBlocks ?? []}
        allowedApps={work.allowedApps}
        workId={work.id}
        blocks={work.blocks}
        eligibleApps={work.eligibleApps}
        details={{
          blurb: work.blurb,
          isNsfw: work.isNsfw,
          name: work.name,
          tags: work.tags.map((tag) => tag.label),
        }}
        isDraft={isDraft}
        isOwner={work.isOwner}
        unpublishedChanges={Boolean(work.unpublishedChanges)}
        version={work.draftedChangesVersion ?? 0}
      >
        <ShelfProvider>
          <ExtensionDependenciesProvider
            dependencies={work.extensionDependencies}
          >
            <ShelfRoom>
              <div className="relative isolate overflow-x-clip pb-chapter">
                <EditCanvas>
                  <article>
                    <WorkHeader
                      connectedApps={connectedApps}
                      creator={creator}
                      work={work}
                      typeLabel={typeLabel}
                      sharedDate={sharedDate}
                      shellClassName={shellClasses}
                    />
                    <WorkBlocks
                      images={work.media}
                      isOwner={work.isOwner}
                      type={work.type}
                      shellClassName={shellClasses}
                    />
                  </article>
                </EditCanvas>
              </div>
            </ShelfRoom>
          </ExtensionDependenciesProvider>
          <WorkspaceSurfaces
            visibility={work.visibility}
            hasOriginal={Boolean(work.original)}
            images={work.media}
            typeName={typeLabel.toLowerCase()}
            preservedPrompts={work.preservedPrompts}
            hasPrivatePrompts={work.hasPrivatePrompts}
            takenDown={Boolean(work.takedown)}
          />
        </ShelfProvider>
      </WorkspaceProvider>
    </DraftedChangesProvider>
  );
}
