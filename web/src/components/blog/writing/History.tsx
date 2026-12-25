"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  keepPostVersion,
  readPostHistory,
  readPostRevision,
  readPostRevisions,
  restorePostRevision,
} from "@/lib/api/posts";
import type { Post, PostByline } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { nearMoment } from "@/lib/dates";
import { historyStream, keptWords, noteWords } from "@/lib/post-history";
import { Shown } from "./Shown";
import type { Writing } from "./use-draft";

const NOW = "now";

export function History({
  byline,
  onClose,
  post,
  writing: { draft, flush, media, take, version },
}: {
  byline: PostByline;
  onClose: () => void;
  post: Post;
  writing: Writing;
}) {
  const { account } = useAuth();
  const [chosen, setChosen] = useState(NOW);
  const [busy, setBusy] = useState("");
  const list = useQuery({
    queryFn: async () => {
      const [kept, done] = await Promise.all([
        readPostRevisions(post.id),
        readPostHistory(post.id),
      ]);
      if (!kept.value) throw new Error(kept.error);
      return historyStream(
        kept.value.revisions,
        done.value?.actions ?? [],
      ).reverse();
    },
    queryKey: ["post", post.id, "history"],
    staleTime: 0,
  });
  const one = useQuery({
    enabled: chosen !== NOW,
    queryFn: async () => {
      const { error, value } = await readPostRevision(post.id, chosen);
      if (!value) throw new Error(error);
      return value;
    },
    queryKey: ["post", post.id, "copy", chosen],
  });
  const strip = useRef<HTMLOListElement>(null);
  const many = list.data?.length;
  useEffect(() => {
    if (many) strip.current?.scrollTo({ left: strip.current.scrollWidth });
  }, [many]);
  if (!draft) return null;
  const who = (handle: string) =>
    !handle ? "Someone" : handle === account?.handle ? "You" : `@${handle}`;
  const failed = () => toast.error("That didn’t work. Try again.");

  const keepNow = async () =>
    (await flush()) &&
    Boolean((await keepPostVersion(post.id, version())).value);

  async function keep() {
    setBusy("keep");
    const kept = await keepNow();
    setBusy("");
    if (!kept) return failed();
    toast.success("Copy saved.");
    void list.refetch();
  }

  // what is on the page now is kept first, so going back never loses it
  async function goBack() {
    setBusy("back");
    const back =
      (await keepNow()) &&
      (await restorePostRevision(post.id, chosen, version()));
    setBusy("");
    if (!back || !back.value) return failed();
    take(back.value, true);
    onClose();
    toast.success("You’re back at that copy. What you had is in the history.");
  }

  const copy = chosen === NOW ? undefined : one.data;
  return (
    <div className="pt-2">
      <div className="time-bar">
        <h2 className="sr-only">History</h2>
        <ol className="time-strip" ref={strip}>
          {list.data?.map((entry) =>
            entry.kind === "edition" ? (
              <Stop
                here={chosen === entry.revision.id}
                key={entry.revision.id}
                name={
                  entry.revision.public && post.status === "published"
                    ? "On the blog now"
                    : keptWords(entry.revision.capturedFor)
                }
                onChoose={() => setChosen(entry.revision.id)}
                under={`${who(entry.revision.capturedBy)}, ${nearMoment(entry.at)}`}
              />
            ) : (
              <li className="time-note" key={entry.action.id}>
                {entry.action.action === "post.schedule.stopped"
                  ? noteWords(entry.action)
                  : `${who(entry.action.actor)} ${noteWords(entry.action)}`}
              </li>
            ),
          )}
          <Stop
            here={chosen === NOW}
            name="Now"
            onChoose={() => setChosen(NOW)}
            under={
              list.data
                ? "What you’re writing"
                : list.isError
                  ? "The history didn’t load"
                  : "Loading…"
            }
          />
        </ol>
        {chosen === NOW ? (
          <Button loading={busy === "keep"} onClick={() => void keep()}>
            Save a copy
          </Button>
        ) : (
          <Button
            disabled={!copy}
            loading={busy === "back"}
            onClick={() => void goBack()}
            variant="primary"
          >
            Go back to this copy
          </Button>
        )}
      </div>
      <div className="time-page" key={copy ? chosen : NOW}>
        {copy || chosen === NOW ? (
          <Shown
            body={copy ? copy.body : draft.body}
            byline={byline}
            header={copy ? copy.header : draft.header}
            id={post.id}
            media={copy ? copy.media : media}
            publishedAt={post.publishedAt}
            slug={post.slug}
            summary={copy ? copy.revision.summary : draft.summary}
            title={copy ? copy.revision.title : draft.title}
          />
        ) : (
          <p className="py-section text-ui text-mute">
            {one.isError ? "That copy didn’t load." : "Loading…"}
          </p>
        )}
      </div>
    </div>
  );
}

function Stop({
  here,
  name,
  onChoose,
  under,
}: {
  here: boolean;
  name: string;
  onChoose: () => void;
  under: string;
}) {
  return (
    <li>
      <button
        aria-pressed={here}
        className="time-stop"
        onClick={onChoose}
        type="button"
      >
        <span className="block text-ui font-semibold text-ink">{name}</span>
        <span className="block text-meta text-mute">{under}</span>
      </button>
    </li>
  );
}
