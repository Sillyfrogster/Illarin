"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "@/components/ui/toast";
import {
  addFilePicture,
  addWorkImage,
  deletePreservedData,
  discardDraftedChanges,
  fetchWork,
  publishWorkVersion,
  removeDisplayCover,
  saveWorkDetails,
  saveWorkPart,
  type WorkDetail,
} from "@/lib/api/query";
import {
  DRAFTED_CHANGES_STALE,
  useDraftedChanges,
} from "@/lib/drafted-changes";
import type { PageTheme } from "@/lib/page-theme";
import { type Spot, textAt, withoutItem, withText } from "@/lib/text-spot";
import type { Missing, Tool } from "./edit-contents";
import { NewFile } from "./NewFile";
import { PublishStep } from "./PublishStep";
import {
  type EditPart,
  NOTES,
  type PartContent,
  partIn,
  partsIn,
  savePart,
} from "./save-part";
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

type PictureRole = Parameters<typeof addWorkImage>[3];
type Waiting = "draft" | "page" | "work";

export type Opened = Tool & { item?: string };

export type Owner = {
  busy?: "add" | "cover" | "display" | "publish" | "discard";
  addMissing: (missing: Missing) => void;
  addPicture: (file: File, role: PictureRole) => Promise<string>;
  addFromFile: (name: string) => Promise<string>;
  removeFromFile: (name: string) => Promise<void>;
  // pictures in the writing are still on their way, and leaving now would lose them
  arriving: boolean;
  setArriving: (arriving: boolean) => void;
  closeEditor: () => void;
  cover: (file: File) => void;
  displayCover: (file: File | null) => void;
  discard: () => void;
  epoch: number;
  file: FileStep;
  hasNotes: boolean;
  // stops the page from being redrawn under the text being typed, until the returned call
  hold: () => () => void;
  keepLook: (look: PageTheme) => void;
  held: string[];
  missing: Missing[];
  named: Record<string, string>;
  openEditor: (tool: Tool, item?: string) => void;
  opened?: Opened;
  readPart: (role: string) => Promise<PartContent | null | undefined>;
  readParts: (tool: Tool) => Promise<EditPart[]>;
  readText: (spot: Spot) => Promise<string | null>;
  removeText: (spot: Spot) => void;
  publish: () => void;
  saving: boolean;
  settle: () => Promise<boolean>;
  stale: boolean;
  trouble: string;
  waiting?: Waiting;
  words: Words;
  work: WorkDetail;
  write: (part: Partial<Words>) => void;
  // reveals says the creator agreed to make a private prompt public
  writePart: (role: string, content: PartContent, reveals?: boolean) => void;
  // set by the page, which keeps the creator's own writing in its look rather than the file
  guide: RefObject<Guided | null>;
  // false when the file can't hold the text, such as letters where a number goes
  writeText: (spot: Spot, text: string) => boolean;
};

type Guided = {
  read: (id: string) => string | undefined;
  write: (id: string, text: string) => void;
};

type Queue = {
  details: boolean;
  look?: PageTheme;
  parts: Record<string, PartContent>;
  reveals?: boolean;
};

const nothing = (): Queue => ({ details: false, parts: {} });
const isWaiting = ({ details, look, parts }: Queue) =>
  details || look !== undefined || Object.keys(parts).length > 0;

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
    : "Illarin didn't answer. Check your connection and try again.";

// pictures uploaded before a work had a gallery join it, or the page would stop showing them
const loosePictures = (work: WorkDetail) =>
  work.media.filter((one) => one.role === "gallery");

export function OwnerProvider({
  children,
  held,
  missing,
  named,
  notes,
  work,
}: {
  children: ReactNode;
  held: string[];
  missing: Missing[];
  named: Record<string, string>;
  notes: string | null;
  work: WorkDetail;
}) {
  const router = useRouter();
  const candidate = useDraftedChanges();
  const [written, setWritten] = useState<Partial<Words>>({});
  const [busy, setBusy] = useState<Owner["busy"]>();
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState<"page" | "work">();
  const [opened, setOpened] = useState<Opened>();
  const [trouble, setTrouble] = useState("");
  const [stale, setStale] = useState(false);
  const [arriving, setArriving] = useState(false);
  const [step, setStep] = useState<WorkDetail | null>(null);
  const [epoch, setEpoch] = useState(0);
  const starting = useRef(false);
  const queue = useRef<Queue>(nothing());
  const running = useRef<Promise<boolean> | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const typing = useRef(false);
  const behind = useRef(false);
  const guide: Owner["guide"] = useRef(null);
  const parts = useRef<Record<string, PartContent>>({});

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
    behind.current = true;
    later.current = setTimeout(() => {
      if (typing.current) return;
      behind.current = false;
      router.refresh();
    }, REFRESH_MS);
  }, [router]);

  const settle = useCallback((): Promise<boolean> => {
    clearTimeout(rest.current);
    const drain = async () => {
      let wrote = false;
      for (;;) {
        const now = queue.current;
        if (!isWaiting(now)) break;
        queue.current = nothing();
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
          for (const [role, content] of Object.entries(now.parts))
            await savePart(candidate, work, role, content, now.reveals);
        } catch (error) {
          const { details, look = now.look, parts, reveals } = queue.current;
          queue.current = {
            details: now.details || details,
            look,
            parts: { ...now.parts, ...parts },
            reveals: now.reveals || reveals,
          };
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
  }, [candidate, refresh, work]);

  const soon = useCallback(
    ({ parts, ...rested }: Partial<Queue>, kind: "page" | "work" = "page") => {
      queue.current = {
        ...queue.current,
        ...rested,
        parts: { ...queue.current.parts, ...parts },
      };
      setTouched((now) => (now === "work" ? now : kind));
      setSaving(true);
      clearTimeout(rest.current);
      rest.current = setTimeout(() => void settle(), REST_MS);
    },
    [settle],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: A new read is what ends the guess.
  useEffect(() => {
    setTouched(undefined);
    if (!starting.current) return;
    starting.current = false;
    setEpoch((now) => now + 1);
  }, [work]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!isWaiting(queue.current) && !running.current) return;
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

  const release = useCallback(() => {
    typing.current = false;
    void settle().then(() => {
      if (behind.current) refresh();
    });
  }, [refresh, settle]);

  const hold = useCallback(() => {
    typing.current = true;
    return release;
  }, [release]);

  const startOver = useCallback(() => {
    starting.current = true;
    queue.current = nothing();
    setWritten({});
    parts.current = {};
    router.refresh();
  }, [router]);

  const stopSaving = async () => {
    clearTimeout(rest.current);
    await running.current;
    return true;
  };

  async function act(
    kind: NonNullable<Owner["busy"]>,
    run: () => unknown,
    ready: () => Promise<boolean> = settle,
  ) {
    if (busy) return;
    setBusy(kind);
    try {
      if (await ready()) await run();
    } catch (error) {
      toast.error(said(error));
    } finally {
      setBusy(undefined);
    }
  }

  const heldPart = useCallback((part: string): PartContent | undefined => {
    const text = guide.current?.read(part);
    return text === undefined ? parts.current[part] : { text };
  }, []);

  const readPart = useCallback(
    async (role: string) => {
      const kept = heldPart(role);
      if (kept) return kept;
      const now = await fetchWork(work.id, undefined, true);
      const content = now && partIn(now, role);
      if (content) parts.current[role] = content;
      return content;
    },
    [heldPart, work.id],
  );

  const writePart: Owner["writePart"] = (role, content, reveals) => {
    if ("text" in content && guide.current?.read(role) !== undefined)
      return guide.current.write(role, content.text);
    parts.current[role] = content;
    if (role === NOTES)
      setWritten((now) => ({ ...now, notes: textAt(content, ["text"]) }));
    soon(
      { parts: { [role]: content }, ...(reveals ? { reveals } : null) },
      role === NOTES ? "page" : "work",
    );
  };

  const openEditor: Owner["openEditor"] = (tool, item) => {
    hold();
    setOpened({ ...tool, item });
  };

  const isDraft = work.lifecycle === "draft";
  const file = useNewFile({ onApplied: startOver, settle, work });

  async function publish() {
    const now = await fetchWork(work.id, undefined, true);
    if (!now) throw new Error("This page didn't load. Try again.");
    if (isDraft || now.unpublishedChanges === "work") return setStep(now);
    if (!now.unpublishedChanges) return router.refresh();
    const answer = await publishWorkVersion(candidate, work.id, {
      notify: false,
      summary: "",
    });
    if (!answer.published) throw new Error(answer.error);
    router.refresh();
    toast.success("Page updated");
  }

  const addMissing: Owner["addMissing"] = ({ add, ...tool }) =>
    void act("add", async () => {
      if (add.length) {
        for (const role of add)
          await saveWorkPart(candidate, work.id, role, {});
        setTouched("work");
        behind.current = true;
        const loose = loosePictures(work);
        if (tool.parts.includes("gallery") && loose.length)
          writePart("gallery", {
            images: loose.map((one) => ({ mediaId: one.id })),
          });
      }
      openEditor(tool);
    });

  const addPicture = useCallback<Owner["addPicture"]>(
    async (file, role) => {
      await settle();
      const id = await addWorkImage(candidate, work.id, file, role);
      if (role !== "notes") setTouched("work");
      behind.current = true;
      return id;
    },
    [candidate, settle, work.id],
  );
  const addFromFile: Owner["addFromFile"] = async (name) => {
    await settle();
    const id = await addFilePicture(candidate, work.id, name);
    setTouched("work");
    behind.current = true;
    return id;
  };
  const removeFromFile: Owner["removeFromFile"] = async (name) => {
    await settle();
    await deletePreservedData(candidate, work.id, name);
    setTouched("work");
    refresh();
  };
  const owner: Owner = {
    arriving,
    setArriving,
    busy,
    addMissing,
    addPicture,
    addFromFile,
    removeFromFile,
    closeEditor: () => {
      setOpened(undefined);
      release();
    },
    cover: (picture) =>
      void act("cover", async () => {
        await addWorkImage(candidate, work.id, picture, "avatar");
        router.refresh();
      }),
    displayCover: (picture) =>
      void act("display", async () => {
        if (picture)
          await addWorkImage(candidate, work.id, picture, "display_cover");
        else await removeDisplayCover(candidate, work.id);
        router.refresh();
      }),
    discard: () =>
      void act(
        "discard",
        async () => {
          await discardDraftedChanges(candidate, work.id);
          await stopSaving();
          startOver();
          setSaving(false);
          setTrouble("");
          toast.success("Changes discarded");
        },
        stopSaving,
      ),
    epoch,
    file,
    hasNotes: notes !== null,
    held,
    hold,
    keepLook: useCallback((look) => soon({ look }), [soon]),
    missing,
    named,
    openEditor,
    opened,
    readPart,
    readParts: async (tool) => {
      const now = await fetchWork(work.id, undefined, true);
      if (!now) throw new Error("This work didn't load.");
      const found = partsIn(now, tool).map((one) => {
        const content = heldPart(one.id) ?? one.content;
        parts.current[one.id] = content;
        return { ...one, content };
      });
      return found;
    },
    publish: () => void act("publish", publish),
    saving,
    settle,
    stale,
    trouble,
    waiting: isDraft
      ? "draft"
      : touched === "work"
        ? touched
        : (work.unpublishedChanges ?? touched),
    words,
    work,
    write: (part) => {
      setWritten((now) => ({ ...now, ...part }));
      const { notes: wrote, ...details } = part;
      if (wrote !== undefined) parts.current[NOTES] = { text: wrote };
      soon({
        ...(Object.keys(details).length ? { details: true } : null),
        ...(wrote === undefined
          ? null
          : { parts: { [NOTES]: { text: wrote } } }),
      });
    },
    readText: async ({ part, path }) => {
      const content = await readPart(part);
      return content && textAt(content, path);
    },
    removeText: ({ part, path }) => {
      const before = parts.current[part];
      if (!before) return;
      writePart(part, withoutItem(before, path));
      toast("Removed", {
        action: { label: "Undo", onClick: () => writePart(part, before) },
      });
    },
    guide,
    writePart,
    writeText: ({ part, path }, text) => {
      const now = heldPart(part);
      const next = now && withText(now, path, text);
      if (!next || next === now) return false;
      writePart(part, next);
      return true;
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
