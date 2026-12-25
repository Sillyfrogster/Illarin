"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { readWorkspace } from "@/lib/api/blog";
import {
  readDeletedPosts,
  readPosts,
  recoverPost,
  startPost,
} from "@/lib/api/posts";
import type { Post, PostMedia } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { type Focus, shownFocus } from "@/lib/cover-focus";
import { nearMoment } from "@/lib/dates";
import { remainingDeletionWindow } from "@/lib/deletion-window";
import { openingWords } from "@/lib/post-contents";
import {
  byStanding,
  type Standing,
  waitingSchedule,
} from "@/lib/post-standing";
import { isUntouched } from "@/lib/post-writing";
import { PostMenu } from "../writing/PostMenu";

const FIRST = 12;
const POSTS = ["blog", "posts"];
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
});
const MONTH = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

function usePosts() {
  return useQuery({
    queryFn: async () => {
      const [posts, deleted] = await Promise.all([
        readPosts(),
        readDeletedPosts(),
      ]);
      if (!posts.value) throw new Error(posts.error);
      return [...posts.value.posts, ...(deleted.value?.posts ?? [])];
    },
    queryKey: POSTS,
    staleTime: 0,
  });
}

// an empty draft someone already has is opened again instead of starting another
export function NewPost() {
  const { account } = useAuth();
  const { data: posts } = usePosts();
  const client = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function start() {
    const blank = posts?.find(
      (one) => isUntouched(one) && one.author.handle === account?.handle,
    );
    if (blank) return router.push(`/posts/${blank.id}`);
    setBusy(true);
    const { value: workspace } = await readWorkspace();
    const kind = workspace?.categories.find((one) => !one.retired);
    const { error, value } = kind
      ? await startPost({ categoryId: kind.id, title: "" })
      : { error: "The blog didn’t answer. Try again.", value: undefined };
    if (!value) {
      setBusy(false);
      return toast.error(error ?? "The post wasn’t started. Try again.");
    }
    router.push(`/posts/${value.id}`);
    void client.invalidateQueries({ queryKey: POSTS });
  }

  return (
    <Button
      disabled={!posts}
      loading={busy}
      onClick={() => void start()}
      variant="primary"
    >
      {busy ? null : <Plus aria-hidden="true" />}
      New post
    </Button>
  );
}

export function PostList({
  everyone = false,
  kind = "",
}: {
  everyone?: boolean;
  kind?: string;
}) {
  const { account } = useAuth();
  const { data, error, refetch } = usePosts();
  const client = useQueryClient();
  const [all, setAll] = useState(false);
  if (!data)
    return (
      <output className="grid justify-items-start gap-3 py-8 text-ui text-mute">
        {error ? error.message : "Loading…"}
        {error ? (
          <Button onClick={() => void refetch()} size="compact">
            Try again
          </Button>
        ) : null}
      </output>
    );

  const posts = data.filter(
    (one) =>
      !isUntouched(one) &&
      (everyone || one.author.handle === account?.handle) &&
      (!kind || one.category.id === kind),
  );
  const groups = byStanding(posts);
  const of = (standing: Standing) =>
    groups.find((one) => one.standing === standing)?.posts ?? [];
  const open = [...of("scheduled"), ...of("draft")];
  const published = of("published");
  const shared = {
    everyone,
    onChanged: (next: Post) => {
      client.setQueryData<Post[]>(POSTS, (held) =>
        held?.map((one) => (one.id === next.id ? next : one)),
      );
      void client.invalidateQueries({ queryKey: POSTS });
    },
  };

  return (
    <div className="grid gap-14">
      {posts.length ? null : (
        <p className="py-6 text-lede text-mute">
          {kind
            ? "No posts of this kind yet."
            : "No posts yet. A new one stays private until you publish it."}
        </p>
      )}
      {open.length ? (
        <ul
          aria-label="Not published yet"
          className="desk-open m-0 list-none p-0"
          data-many={open.length}
        >
          {open.map((post) => (
            <Open key={post.id} post={post} {...shared} />
          ))}
        </ul>
      ) : null}
      {byMonth(all ? published : published.slice(0, FIRST)).map((month) => (
        <Group
          key={month.name}
          name={month.name}
          posts={month.posts}
          {...shared}
        />
      ))}
      {!all && published.length > FIRST ? (
        <Button className="justify-self-center" onClick={() => setAll(true)}>
          Show all {published.length}
        </Button>
      ) : null}
      {(["unpublished", "deleted"] as const).map((standing) =>
        of(standing).length ? (
          <Group
            key={standing}
            name={standing === "deleted" ? "Deleted" : "Unpublished"}
            posts={of(standing)}
            {...shared}
          />
        ) : null,
      )}
    </div>
  );
}

function byMonth(posts: Post[]) {
  const months: { name: string; posts: Post[] }[] = [];
  for (const post of posts) {
    const name = MONTH.format(new Date(post.publishedAt ?? post.updatedAt));
    const last = months.at(-1);
    if (last?.name === name) last.posts.push(post);
    else months.push({ name, posts: [post] });
  }
  return months;
}

type Shared = { everyone: boolean; onChanged: (post: Post) => void };

const pictureOf = (post: Post) =>
  post.media.find((one) => one.id === post.header?.mediaId) ??
  post.media.find((one) => one.purpose === "body");

const writerOf = (post: Post) =>
  post.byline?.displayName || `@${post.byline?.handle ?? post.author.handle}`;

function Name({ className, post }: { className: string; post: Post }) {
  return (
    <h3 className={cn("text-balance [overflow-wrap:anywhere]", className)}>
      <Link
        className={cn(
          "desk-link outline-none! group-hover/post:text-accent focus-visible:before:ring-2 focus-visible:before:ring-accent",
          post.title ? "text-ink" : "text-mute",
        )}
        href={`/posts/${post.id}`}
      >
        {post.title || "No title yet"}
      </Link>
    </h3>
  );
}

function Open({ everyone, onChanged, post }: Shared & { post: Post }) {
  const picture = pictureOf(post);
  const waiting = waitingSchedule(post);
  const late = post.schedule?.state === "stopped";
  return (
    <li className="group/post relative">
      <div className="post-picture">
        {picture ? (
          <Picture held={picture} />
        ) : (
          <p className="desk-words">
            {openingWords(post.body) || post.summary || "Nothing written yet"}
          </p>
        )}
        <div
          className={cn(
            "post-notch flex items-center gap-2 text-ui font-medium",
            late ? "text-stop" : waiting ? "text-accent" : "text-mute",
          )}
        >
          {waiting ? <Clock aria-hidden="true" className="size-4" /> : null}
          {late
            ? "Didn’t go live on time"
            : waiting
              ? `Goes live ${nearMoment(waiting.at)}`
              : "Draft"}
        </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Name
            className="text-name-l font-semibold tracking-[-0.025em]"
            post={post}
          />
          <p className="mt-1.5 text-ui text-mute">
            {post.category.label}
            {everyone ? ` · ${writerOf(post)}` : null}
            {waiting?.behind
              ? " · Changed since it was scheduled"
              : ` · Changed ${DAY.format(new Date(post.updatedAt))}`}
          </p>
        </div>
        <div className="relative z-1">
          <PostMenu onChanged={onChanged} post={post} />
        </div>
      </div>
    </li>
  );
}

function Group({
  name,
  posts,
  ...shared
}: Shared & { name: string; posts: Post[] }) {
  return (
    <section className="post-month">
      <h2 className="text-article font-semibold text-ink">{name}</h2>
      <ul className="m-0 grid list-none gap-4 p-0">
        {posts.map((post) => (
          <Line key={post.id} post={post} {...shared} />
        ))}
      </ul>
    </section>
  );
}

function Line({ everyone, onChanged, post }: Shared & { post: Post }) {
  const [busy, setBusy] = useState(false);
  const picture = pictureOf(post);
  const note = noteOf(post);

  async function restore() {
    setBusy(true);
    const { error, value } = await recoverPost(post.id, post.version);
    setBusy(false);
    if (value) onChanged(value);
    else toast.error(error ?? "The post wasn’t restored.");
  }

  return (
    <li className="desk-line group/post">
      <div className="min-w-0">
        <Name
          className="text-section leading-snug font-semibold tracking-[-0.015em]"
          post={post}
        />
        <p className="mt-1 text-ui text-mute">
          {post.category.label}
          {everyone ? ` · ${writerOf(post)}` : null}
          {" · "}
          {whenOf(post)}
        </p>
        {note ? (
          <p
            className={cn(
              "mt-0.5 text-ui",
              post.schedule?.state === "stopped" ? "text-stop" : "text-accent",
            )}
          >
            {note}
          </p>
        ) : null}
      </div>
      {picture ? (
        <div className="post-picture">
          <Picture held={picture} />
        </div>
      ) : null}
      <div className="relative z-1">
        {post.deletion ? (
          <Button loading={busy} onClick={() => void restore()} size="compact">
            Restore
          </Button>
        ) : (
          <PostMenu onChanged={onChanged} post={post} />
        )}
      </div>
    </li>
  );
}

function Picture({ held }: { held: PostMedia }) {
  const [focus, setFocus] = useState<Focus>();
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      loading="lazy"
      onLoad={(event) => setFocus(shownFocus(event.currentTarget))}
      src={held.url}
      style={{ objectPosition: focus ? `${focus.x}% ${focus.y}%` : undefined }}
    />
  );
}

function noteOf(post: Post): string {
  if (post.deletion) return "";
  if (post.schedule?.state === "stopped") return "Didn’t go live on time";
  const waiting = waitingSchedule(post);
  if (waiting) return `Changes go live ${nearMoment(waiting.at)}`;
  return post.status === "published" && post.changed
    ? "Has changes that aren’t on the blog"
    : "";
}

function whenOf(post: Post): string {
  if (post.deletion) return remainingDeletionWindow(post.deletion.until);
  const at = post.unpublishing?.at;
  if (post.status === "unpublished")
    return `Unpublished ${DAY.format(new Date(at ?? post.updatedAt))}`;
  return DAY.format(new Date(post.publishedAt ?? post.updatedAt));
}
