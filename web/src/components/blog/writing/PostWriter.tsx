"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, History as Clock, Eye, PencilLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { shellClasses } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { Gate } from "@/components/ui/gate";
import { toast } from "@/components/ui/toast";
import { PageWaiting } from "@/components/ui/waiting";
import { useWriterPictures } from "@/components/ui/writer/use-writer-pictures";
import { Writer as TextWriter } from "@/components/ui/writer/Writer";
import { WrittenPictures } from "@/components/ui/written-picture";
import { readWorkspace } from "@/lib/api/blog";
import {
  keepPostVersion,
  readPost,
  recoverPost,
  republishPost,
} from "@/lib/api/posts";
import { fetchProfile, type Post, type PostByline } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { postPath } from "@/lib/blog-paths";
import { cn, focusRing } from "@/lib/cn";
import { nearMoment } from "@/lib/dates";
import { remainingDeletionWindow } from "@/lib/deletion-window";
import { waitingSchedule } from "@/lib/post-standing";
import { readPostWorks } from "@/lib/post-works";
import { heldIn } from "../ArticleBody";
import { Writer } from "../Writer";
import { History } from "./History";
import { Outline } from "./Outline";
import { PostMenu } from "./PostMenu";
import { PostTopEditor } from "./PostTopEditor";
import { PublishDialog } from "./PublishDialog";
import { Shown } from "./Shown";
import { useDraft, type Writing } from "./use-draft";

type Mode = "write" | "read" | "history";

const readWork = async (id: string) => (await readPostWorks([id])).works[0];

export function PostWriter({ id }: { id: string }) {
  const { account } = useAuth();
  const writing = useDraft(id);
  const { load, post, trouble } = writing;
  const signedIn = Boolean(account);
  useEffect(() => {
    if (signedIn) void load();
  }, [load, signedIn]);

  if (account === undefined)
    return <PageWaiting>Checking your account…</PageWaiting>;
  if (!account)
    return (
      <div className={cn(shellClasses, "pt-14")}>
        <Gate
          action="Sign in"
          heading="Sign in to write"
          href="/sign-in"
          line="Only admins and the people they choose write for the blog."
        />
      </div>
    );
  if (!post) return <PageWaiting>{trouble || "Opening the post…"}</PageWaiting>;
  return (
    <Page admin={account.role === "admin"} post={post} writing={writing} />
  );
}

function Page({
  admin,
  post,
  writing,
}: {
  admin: boolean;
  post: Post;
  writing: Writing;
}) {
  const router = useRouter();
  const { change, draft, flush, load, media, opened, saving, take, trouble } =
    writing;
  const [mode, setMode] = useState<Mode>("write");
  const [sheet, setSheet] = useState<"publish" | "settings">();
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const handle = post.byline?.handle ?? post.author.handle;
  const { data: profile } = useQuery({
    enabled: !post.byline,
    queryFn: () => fetchProfile(handle),
    queryKey: ["post-author", handle],
    retry: false,
  });
  const { data: workspace } = useQuery({
    queryFn: async () => (await readWorkspace()).value ?? null,
    queryKey: ["blog", "workspace"],
  });
  if (!draft) return null;

  const byline: PostByline = post.byline ?? {
    avatar: profile?.avatar,
    contactEmail: "",
    displayName: profile?.displayName ?? "",
    handle,
    historical: false,
  };
  const desk = admin ? "/staff/blog" : "/posts";
  const deleted = Boolean(post.deletion);
  const shown = deleted ? "read" : mode;
  const pending = saving !== "saved";
  const waiting = waitingSchedule(post);
  const changed = post.changed || pending;

  async function back() {
    setBusy(true);
    const answer = await recoverPost(post.id, post.version);
    setBusy(false);
    if (answer.value) take(answer.value, true);
    else toast.error(answer.error ?? "The post wasn’t restored.");
  }

  async function publishAgain() {
    setBusy(true);
    const saved = (await flush()) && (await readPost(post.id)).value;
    let revision = saved ? saved.publicRevisionId : undefined;
    let error: string | undefined;
    if (saved && (saved.changed || !revision)) {
      const kept = await keepPostVersion(post.id, saved.version);
      revision = kept.value?.id;
      error = kept.error;
    }
    if (saved && revision) {
      const done = await republishPost(post.id, saved.version, revision);
      error = done.error;
      if (done.value) {
        take(done.value);
        toast.success("The post is back on the blog.");
      }
    }
    setBusy(false);
    if (!saved || !revision || error)
      toast.error(error ?? "The post wasn’t published. Try again.");
  }

  const main = deleted ? (
    <Button loading={busy} onClick={() => void back()} variant="primary">
      Restore
    </Button>
  ) : post.status === "unpublished" ? (
    <Button
      disabled={adding}
      loading={busy}
      onClick={() => void publishAgain()}
      variant="primary"
    >
      Publish again
    </Button>
  ) : post.status === "published" && !changed && !waiting ? (
    <Button asChild>
      <Link href={postPath(post.slug)}>Open on the blog</Link>
    </Button>
  ) : (
    <Button
      disabled={adding || saving === "conflict"}
      onClick={() => setSheet("publish")}
      variant="primary"
    >
      {waiting
        ? "Change schedule"
        : post.status === "published"
          ? "Publish changes"
          : "Publish"}
    </Button>
  );

  const toggle = (next: Mode, Icon: typeof Eye, label: string) => {
    const on = mode === next;
    const Shape = on ? PencilLine : Icon;
    return (
      <Button
        aria-label={on ? "Back to writing" : label}
        className="max-sm:px-3"
        onClick={() => {
          setMode(on ? "write" : next);
          scrollTo({ top: 0, behavior: "instant" });
        }}
        variant="ghost"
      >
        <Shape aria-hidden="true" />
        <span className="max-sm:sr-only">{on ? "Write" : label}</span>
      </Button>
    );
  };

  return (
    <div className={cn(shellClasses, "pb-chapter")}>
      <div className="editor-bar bar-fade" data-under-header="">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            className={cn(
              "-ml-1 inline-flex min-h-control shrink-0 items-center gap-2 rounded-chip px-1 text-ui font-medium text-mute hover:text-ink",
              focusRing,
            )}
            href={desk}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">Posts</span>
          </Link>
          <p
            aria-live="polite"
            className={cn(
              "min-w-0 truncate text-meta max-sm:sr-only",
              saving === "refused" || saving === "conflict"
                ? "text-stop"
                : "text-mute",
            )}
          >
            {saidOf(writing, post)}
          </p>
        </div>
        <div
          className="editor-tools"
          hidden={shown !== "write"}
          ref={setTools}
        />
        <div className="editor-acts">
          {deleted ? null : (
            <>
              {toggle("history", Clock, "History")}
              {toggle("read", Eye, "Preview")}
              <PostMenu
                editing
                onChanged={(next) => {
                  if (next.deletion) router.push(desk);
                  else take(next);
                }}
                onSettings={() => setSheet("settings")}
                post={post}
                ready={async () =>
                  (await flush()) ? writing.version() : undefined
                }
              />
            </>
          )}
          <span className="ml-1">{main}</span>
        </div>
      </div>

      {saving === "conflict" ? (
        <Notice
          action="Open the newer copy"
          onAct={() => void load()}
          tone="stop"
        >
          This post was saved somewhere else, so what you typed here isn’t
          saved. Copy anything you want to keep first.
        </Notice>
      ) : saving === "refused" ? (
        <Notice action="Try again" onAct={() => void flush()} tone="stop">
          Not saved. {trouble}
        </Notice>
      ) : null}
      {post.deletion ? (
        <Notice>
          @{post.deletion.by} deleted this post.{" "}
          {remainingDeletionWindow(post.deletion.until)} to restore it.
        </Notice>
      ) : post.unpublishing && post.status === "unpublished" ? (
        <Notice>
          @{post.unpublishing.by} took this off the blog{" "}
          {nearMoment(post.unpublishing.at)}.
          {post.unpublishing.explanation
            ? ` Readers see: “${post.unpublishing.explanation}”`
            : ""}
          {post.unpublishing.reason
            ? ` Private note: “${post.unpublishing.reason}”`
            : ""}
        </Notice>
      ) : post.schedule?.state === "stopped" ? (
        <Notice tone="stop">
          This was meant to go live {nearMoment(post.schedule.at)} and didn’t.{" "}
          {post.schedule.stoppedBecause}
        </Notice>
      ) : waiting && (waiting.behind || pending) ? (
        <Notice action="Use the new writing" onAct={() => setSheet("publish")}>
          You changed the post after you scheduled it. It still goes live the
          way it was.
        </Notice>
      ) : null}

      {shown === "write" ? null : shown === "history" ? (
        <History
          byline={byline}
          onClose={() => setMode("write")}
          post={post}
          writing={writing}
        />
      ) : (
        <div className="pt-5">
          <Shown
            body={draft.body}
            byline={byline}
            contents
            header={draft.header}
            id={post.id}
            media={media}
            publishedAt={post.publishedAt}
            slug={post.slug}
            summary={draft.summary}
            title={draft.title}
          />
        </div>
      )}

      {deleted ? null : (
        <div className="pt-5" hidden={shown !== "write"}>
          <PostTopEditor
            writer={<Writer byline={byline} day={post.publishedAt} />}
            writing={writing}
          />
          <div className="post-columns mt-8 items-start">
            <div className="min-w-0" id="post-words">
              <WrittenPictures held={heldIn(media)} key={opened}>
                <Words
                  bar={tools}
                  body={draft.body}
                  onBusy={setAdding}
                  onText={(body) => change({ body })}
                  upload={writing.upload}
                />
              </WrittenPictures>
            </div>
            <aside className="max-lg:hidden lg:sticky lg:top-[calc(var(--site-header-offset)+5.5rem)]">
              <Outline body={draft.body} />
            </aside>
          </div>
        </div>
      )}
      {sheet ? (
        <PublishDialog
          admin={admin}
          categories={workspace?.categories ?? [post.category]}
          onClose={() => setSheet(undefined)}
          post={post}
          settingsOnly={sheet === "settings"}
          writing={writing}
        />
      ) : null}
    </div>
  );
}

function Words({
  bar,
  body,
  onBusy,
  onText,
  upload,
}: {
  bar: HTMLElement | null;
  body: string;
  onBusy: (busy: boolean) => void;
  onText: (body: string) => void;
  upload: Writing["upload"];
}) {
  const pictures = useWriterPictures(
    async (file) => (await upload("body", file)).id,
  );
  return (
    <TextWriter
      bar={bar}
      className="post-body text-ink/90 [--writer-height:40svh]"
      kit="page"
      label="Post"
      onBusy={onBusy}
      onText={onText}
      pictures={pictures}
      placeholder="Write the post, or paste it"
      value={body}
      works={readWork}
    />
  );
}

function Notice({
  action,
  children,
  onAct,
  tone = "plain",
}: {
  action?: string;
  children: ReactNode;
  onAct?: () => void;
  tone?: "plain" | "stop";
}) {
  return (
    <div
      className={cn(
        "mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-control px-4 py-2.5 text-ui",
        tone === "stop" ? "bg-stop-wash text-stop" : "bg-fill text-ink",
      )}
      role={tone === "stop" ? "alert" : undefined}
    >
      <p className="min-w-0 flex-1 basis-80 [overflow-wrap:anywhere]">
        {children}
      </p>
      {action ? (
        <Button onClick={onAct} size="compact">
          {action}
        </Button>
      ) : null}
    </div>
  );
}

function saidOf({ saving }: Writing, post: Post): string {
  if (saving === "conflict" || saving === "refused") return "Not saved";
  if (saving !== "saved") return "Saving…";
  if (post.deletion) return "Deleted";
  const waiting = waitingSchedule(post);
  if (waiting) return `Goes live ${nearMoment(waiting.at)}`;
  if (post.status === "published")
    return post.changed ? "Saved, not on the blog yet" : "On the blog";
  return "Saved";
}
