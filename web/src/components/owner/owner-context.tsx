"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  addWorkImage,
  fetchWork,
  publishWorkVersion,
  restoreWorkVersion,
  saveWorkDetails,
  type WorkDetail,
} from "@/lib/api/query";
import {
  DRAFTED_CHANGES_STALE,
  useDraftedChanges,
} from "@/lib/drafted-changes";
import type { PageTheme } from "@/lib/page-theme";
import { NewFile } from "./NewFile";
import { PublishStep } from "./PublishStep";
import { saveNotes } from "./save-notes";
import { type FileStep, useNewFile } from "./use-new-file";

const REST_MS = 700;
const REFRESH_MS = 600;

export type Words = {
  name: string;
  blurb: string;
  tags: string[];
  isNsfw: boolean | null;
  notes: string;
};

type Waiting = "draft" | "page" | "work";

export type Owner = {
  busy?: "cover" | "publish" | "discard";
  cover: (file: File) => void;
  discard: () => void;
  epoch: number;
  file: FileStep;
  hasNotes: boolean;
  keepLook: (look: PageTheme) => void;
  publish: () => void;
  saving: boolean;
  settle: () => Promise<boolean>;
  stale: boolean;
  trouble: string;
  waiting?: Waiting;
  words: Words;
  work: WorkDetail;
  write: (part: Partial<Words>) => void;
};

type Queue = { details: boolean; look?: PageTheme; notes?: string };

const OwnerContext = createContext<Owner | null>(null);

// null for visitors, and on pages that are not a work's
export const useMaybeOwner = () => useContext(OwnerContext);

export function useOwner(): Owner {
  const owner = useContext(OwnerContext);
  if (!owner) throw new Error("useOwner needs an OwnerProvider above it");
  return owner;
}

const said = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Illarin could not be reached. Check your connection and try again.";

export function OwnerProvider({
  children,
  notes,
  work,
}: {
  children: ReactNode;
  notes: string | null;
  work: WorkDetail;
}) {
  const router = useRouter();
  const candidate = useDraftedChanges();
  const [written, setWritten] = useState<Partial<Words>>({});
  const [busy, setBusy] = useState<Owner["busy"]>();
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [stale, setStale] = useState(false);
  const [step, setStep] = useState<WorkDetail | null>(null);
  const [epoch, setEpoch] = useState(0);
  const starting = useRef(false);
  const queue = useRef<Queue>({ details: false });
  const running = useRef<Promise<boolean> | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);

  const words = useMemo(
    (): Words => ({
      name: work.name,
      blurb: work.blurb,
      tags: work.tags.map((tag) => tag.label),
      isNsfw: work.isNsfw,
      notes: notes ?? "",
      ...written,
    }),
    [notes, work, written],
  );
  const latest = useRef(words);
  latest.current = words;

  const refresh = useCallback(() => {
    clearTimeout(later.current);
    later.current = setTimeout(() => router.refresh(), REFRESH_MS);
  }, [router]);

  const settle = useCallback((): Promise<boolean> => {
    clearTimeout(rest.current);
    const drain = async () => {
      let wrote = false;
      for (;;) {
        const now = queue.current;
        if (!now.details && !now.look && now.notes === undefined) break;
        queue.current = { details: false };
        wrote = true;
        setSaving(true);
        try {
          if (now.details || now.look) {
            const { blurb, isNsfw, name, tags } = latest.current;
            await saveWorkDetails(candidate, work.id, {
              blurb,
              isNsfw,
              look: now.look,
              name,
              tags,
            });
          }
          if (now.notes !== undefined)
            await saveNotes(candidate, work.id, now.notes);
        } catch (error) {
          const { details, look = now.look, notes = now.notes } = queue.current;
          queue.current = { details: now.details || details, look, notes };
          setTrouble(said(error));
          setSaving(false);
          return false;
        }
      }
      setSaving(false);
      setTrouble("");
      if (wrote) refresh();
      return true;
    };
    running.current ??= drain().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [candidate, refresh, work.id]);

  const soon = useCallback(
    (part: Partial<Queue>) => {
      queue.current = { ...queue.current, ...part };
      setTouched(true);
      clearTimeout(rest.current);
      rest.current = setTimeout(() => void settle(), REST_MS);
    },
    [settle],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: A new read is what ends the guess.
  useEffect(() => {
    setTouched(false);
    if (!starting.current) return;
    starting.current = false;
    setEpoch((now) => now + 1);
  }, [work]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const { details, look, notes } = queue.current;
      if (!details && !look && notes === undefined && !running.current) return;
      void settle();
      event.preventDefault();
    };
    const old = () => setStale(true);
    addEventListener("beforeunload", warn);
    addEventListener(DRAFTED_CHANGES_STALE, old);
    return () => {
      removeEventListener("beforeunload", warn);
      removeEventListener(DRAFTED_CHANGES_STALE, old);
      void settle();
      clearTimeout(later.current);
    };
  }, [settle]);

  const startOver = useCallback(() => {
    starting.current = true;
    queue.current = { details: false };
    setWritten({});
    router.refresh();
  }, [router]);

  async function act(kind: NonNullable<Owner["busy"]>, run: () => unknown) {
    if (busy) return;
    setBusy(kind);
    try {
      if (await settle()) await run();
    } catch (error) {
      toast.error(said(error));
    } finally {
      setBusy(undefined);
    }
  }

  const isDraft = work.lifecycle === "draft";
  const file = useNewFile({ onApplied: startOver, settle, work });

  async function publish() {
    const now = await fetchWork(work.id, undefined, true);
    if (!now) throw new Error("Illarin could not read this page. Try again.");
    if (isDraft || now.unpublishedChanges === "work") return setStep(now);
    if (!now.unpublishedChanges) return router.refresh();
    const answer = await publishWorkVersion(candidate, work.id, {
      discord: false,
      notify: false,
      summary: "",
    });
    if (!answer.published) throw new Error(answer.error);
    router.refresh();
    toast.success("Page updated");
  }

  const owner: Owner = {
    busy,
    cover: (picture) =>
      void act("cover", async () => {
        await addWorkImage(candidate, work.id, picture, "avatar");
        router.refresh();
      }),
    discard: () =>
      void act("discard", async () => {
        if (!work.latestVersion) return;
        await restoreWorkVersion(candidate, work.id, work.latestVersion.number);
        startOver();
        toast.success("Changes discarded");
      }),
    epoch,
    file,
    hasNotes: notes !== null,
    keepLook: useCallback((look) => soon({ look }), [soon]),
    publish: () => void act("publish", publish),
    saving,
    settle,
    stale,
    trouble,
    waiting: isDraft
      ? "draft"
      : (work.unpublishedChanges ?? (touched ? "page" : undefined)),
    words,
    work,
    write: (part) => {
      setWritten((now) => ({ ...now, ...part }));
      const { notes: wrote, ...details } = part;
      soon({
        ...(Object.keys(details).length ? { details: true } : null),
        ...(wrote === undefined ? null : { notes: wrote }),
      });
    },
  };

  return (
    <OwnerContext.Provider value={owner}>
      {children}
      <NewFile />
      {step ? (
        <PublishStep
          onClose={() => {
            setStep(null);
            router.refresh();
          }}
          work={step}
        />
      ) : null}
    </OwnerContext.Provider>
  );
}
