"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "@/components/ui/toast";
import { ask } from "@/lib/api/request";
import type {
  SetupChange,
  SetupPlace,
  SetupWork,
  ShownItem,
  ShownSetup,
} from "@/lib/setups";
import { type Sending, useSetupSending } from "./use-setup-sending";

const SAVE_MS = 600;

type Written = Pick<ShownSetup, "items" | "name" | "note">;

type SetupOnPage = {
  setup: ShownSetup;
  editing: boolean;
  edit: (on: boolean) => void;
  write: (part: Partial<Written>) => void;
  act: (change: SetupChange) => Promise<boolean>;
  busy: boolean;
  saving: boolean;
  send: Sending;
  linking: boolean;
  link: (open: boolean) => void;
};

const SetupContext = createContext<SetupOnPage | null>(null);

export function useSetup(): SetupOnPage {
  const setup = useContext(SetupContext);
  if (!setup) throw new Error("useSetup needs a SetupProvider above it");
  return setup;
}

const SAVED_LATE = "Your last change wasn’t saved.";

export function changeSetup(id: string, change: SetupChange) {
  const at = `/setups/${id}`;
  const send = (
    method: "DELETE" | "POST" | "PUT",
    path: string,
    body?: object,
  ) => ask<void>(method, path, { body });
  switch (change.act) {
    case "save": {
      const { items, name, note } = change.page;
      return send("PUT", at, {
        items: items.map(({ words, work }) => ({ words, work })),
        name,
        note,
        removed: change.removed,
      });
    }
    case "add":
      return send("POST", `${at}/works`, { work: change.work });
    case "publish":
      return send("POST", `${at}/publish`, { place: change.place ?? "listed" });
    case "place":
      return send("PUT", `${at}/place`, { place: change.place });
    case "hide":
      return send("PUT", `/works/${change.work}/setups/${id}`, {
        hidden: change.hidden,
      });
    case "discard":
      return send("DELETE", `${at}/changes`);
    case "restore":
      return send("POST", `${at}/restore`);
    case "delete":
      return send("DELETE", at);
  }
}

// a late refresh can carry older words
const keepWritten = (
  now: ShownSetup,
  read: ShownSetup,
  seen: Set<string | undefined>,
): ShownSetup => ({
  ...read,
  items: [
    ...now.items.map((one) => ({
      ...(read.items.find(({ work }) => work === one.work) ?? one),
      words: one.words,
    })),
    ...read.items.filter(({ work }) => !seen.has(work)),
  ],
  name: now.name,
  note: now.note,
});

export function SetupProvider({
  children,
  initial,
  opened,
}: {
  children: ReactNode;
  initial: ShownSetup;
  opened: boolean;
}) {
  const router = useRouter();
  const [setup, setSetup] = useState(initial);
  const [editing, setEditing] = useState(opened && initial.isOwner);
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const newest = useRef(setup);
  const unsaved = useRef(false);
  const writing = useRef(editing);
  const saves = useRef(Promise.resolve(true));
  const seen = useRef(new Set(initial.items.map((one) => one.work)));

  useEffect(() => {
    if (unsaved.current) return;
    newest.current = writing.current
      ? keepWritten(newest.current, initial, seen.current)
      : initial;
    for (const { work } of initial.items) seen.current.add(work);
    setSetup(newest.current);
  }, [initial]);

  useEffect(() => {
    if (!editing) return;
    const look = () => {
      if (!document.hidden && !unsaved.current) router.refresh();
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [editing, router]);

  function save(): Promise<boolean> {
    clearTimeout(timer.current);
    saves.current = saves.current.then(async () => {
      if (!unsaved.current) return true;
      const page = newest.current;
      const kept = new Set(page.items.map((one) => one.work));
      const removed = [...seen.current].flatMap((one) =>
        one && !kept.has(one) ? [one] : [],
      );
      const { error } = await changeSetup(page.id, {
        act: "save",
        page,
        removed,
      });
      if (error) toast.error(`${SAVED_LATE} ${error}`, { id: "setup-save" });
      else if (newest.current === page) unsaved.current = false;
      setSaving(unsaved.current);
      return !error;
    });
    return saves.current;
  }

  function write(part: Partial<Written>) {
    const next = {
      ...newest.current,
      ...part,
      waiting: newest.current.place !== "draft",
    };
    newest.current = next;
    for (const { work } of next.items) seen.current.add(work);
    setSetup(next);
    unsaved.current = true;
    setSaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if ((await save()) && part.items) router.refresh();
    }, SAVE_MS);
  }

  async function act(change: SetupChange) {
    setBusy(true);
    if (change.act === "discard") {
      clearTimeout(timer.current);
      await saves.current;
      unsaved.current = false;
      setSaving(false);
    } else if (!(await save())) {
      setBusy(false);
      return false;
    }
    const { error } = await changeSetup(setup.id, change);
    setBusy(false);
    if (error) toast.error(error);
    else router.refresh();
    return !error;
  }

  return (
    <SetupContext.Provider
      value={{
        act,
        busy,
        edit: (on) => {
          setEditing(on);
          writing.current = on;
          if (!on) void save().then(() => router.refresh());
          scrollTo({ top: 0, behavior: "smooth" });
        },
        editing,
        link: setLinking,
        linking,
        saving,
        send: useSetupSending(setup.id, setup.items),
        setup,
        write,
      }}
    >
      {children}
    </SetupContext.Provider>
  );
}

export const placeLine: Record<SetupPlace, string> = {
  draft: "Only you can see this draft",
  listed: "Visitors can’t see your changes yet",
  unlisted: "Visitors can’t see your changes yet",
};

export const picked = (work: SetupWork): ShownItem => ({
  shown: work,
  words: "",
  work: work.id,
});

export const without = (items: ShownItem[], work?: string) =>
  items.filter((one) => one.work !== work);
