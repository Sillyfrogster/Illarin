"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readPost, saveDraftedChanges, uploadPostMedia } from "@/lib/api/posts";
import type { Post, PostMedia, PostMediaPurpose } from "@/lib/api/query";
import { type Draft, draftFromPost, mergedMedia } from "@/lib/post-writing";

const PAUSE = 1000;

export type Saving = "saved" | "waiting" | "saving" | "refused" | "conflict";

type Held = {
  busy?: Promise<boolean>;
  clash?: boolean;
  draft?: Draft;
  sent?: Draft;
  timer?: ReturnType<typeof setTimeout>;
  version: number;
};

// saves go one at a time, and whatever was typed meanwhile goes in the next one
export function useDraft(id: string) {
  const [post, setPost] = useState<Post>();
  const [draft, setDraft] = useState<Draft>();
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [saving, setSaving] = useState<Saving>("saved");
  const [trouble, setTrouble] = useState("");
  const [opened, setOpened] = useState(0);
  const held = useRef<Held>({ version: 0 });

  const take = useCallback((written: Post, rewrite = false) => {
    const now = held.current;
    now.version = written.version;
    setPost(written);
    if (!rewrite && now.draft && written.publishedAt) {
      const settled = { ...now.draft, slug: written.slug };
      if (now.sent === now.draft) now.sent = settled;
      now.draft = settled;
      setDraft(settled);
    }
    if (!rewrite) return;
    now.draft = draftFromPost(written);
    now.sent = now.draft;
    now.clash = false;
    setDraft(now.draft);
    setMedia(written.media);
    setSaving("saved");
    setTrouble("");
    setOpened((count) => count + 1);
  }, []);

  const load = useCallback(async () => {
    const { error, value } = await readPost(id);
    if (value) take(value, true);
    else setTrouble(error ?? "The post didn’t load.");
  }, [id, take]);

  const flush = useCallback((): Promise<boolean> => {
    const now = held.current;
    clearTimeout(now.timer);
    if (now.clash) return Promise.resolve(false);
    const send = async () => {
      while (now.draft && now.draft !== now.sent) {
        const sending: Draft = now.draft;
        setSaving("saving");
        const { error, refusal, value } = await saveDraftedChanges(id, {
          ...sending,
          version: now.version,
        });
        if (!value) {
          now.clash = refusal?.version !== undefined;
          setTrouble(error ?? "");
          setSaving(now.clash ? "conflict" : "refused");
          return false;
        }
        now.sent = sending;
        now.version = value.version;
        setPost(value);
        setMedia((before) => mergedMedia(before, value.media));
      }
      setSaving("saved");
      setTrouble("");
      return true;
    };
    now.busy ??= send().finally(() => {
      now.busy = undefined;
    });
    return now.busy;
  }, [id]);

  const change = useCallback(
    (patch: Partial<Draft>) => {
      const now = held.current;
      if (!now.draft) return;
      now.draft = { ...now.draft, ...patch };
      setDraft(now.draft);
      if (now.clash) return;
      setSaving("waiting");
      clearTimeout(now.timer);
      now.timer = setTimeout(() => void flush(), PAUSE);
    },
    [flush],
  );

  const upload = useCallback(
    async (purpose: PostMediaPurpose, file: File): Promise<PostMedia> => {
      const { error, value } = await uploadPostMedia(id, purpose, file);
      if (!value)
        throw new Error(error ?? "The picture wasn’t added. Try again.");
      setMedia((before) => [...before, value]);
      return value;
    },
    [id],
  );

  useEffect(() => {
    const now = held.current;
    const unsaved = () => now.draft !== now.sent;
    const hide = () => {
      if (document.visibilityState === "hidden" && unsaved()) void flush();
    };
    const leave = (event: BeforeUnloadEvent) => {
      if (unsaved()) event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "s" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      void flush();
    };
    addEventListener("visibilitychange", hide);
    addEventListener("beforeunload", leave);
    addEventListener("keydown", onKeyDown);
    return () => {
      removeEventListener("visibilitychange", hide);
      removeEventListener("beforeunload", leave);
      removeEventListener("keydown", onKeyDown);
      if (unsaved()) void flush();
    };
  }, [flush]);

  return {
    change,
    draft,
    flush,
    load,
    media,
    opened,
    post,
    saving,
    take,
    trouble,
    upload,
    version: () => held.current.version,
  };
}

export type Writing = ReturnType<typeof useDraft>;
