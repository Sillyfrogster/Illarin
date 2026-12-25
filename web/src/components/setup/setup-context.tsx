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
import type {
  SetupChange,
  SetupPage,
  SetupPlace,
  ShownItem,
  ShownSetup,
} from "@/lib/setups";
import { type Sending, useSetupSending } from "./use-setup-sending";

const SAVE_MS = 600;

type Written = Pick<ShownSetup, "items" | "name" | "note">;

export type SetupOnPage = {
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

export async function changeSetup(id: string, change: SetupChange) {
  try {
    const answer = await fetch(`/setups/${id}`, {
      body: JSON.stringify(change),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    return answer.status;
  } catch {
    return 0;
  }
}

const pageOf = ({ items, name, note }: Written): SetupPage => ({
  items: items.flatMap(({ called, id, words, work }) =>
    called ? [{ called, id, words, work }] : [],
  ),
  name,
  note,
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

  useEffect(() => {
    if (unsaved.current) return;
    newest.current = initial;
    setSetup(initial);
  }, [initial]);

  async function save(): Promise<boolean> {
    clearTimeout(timer.current);
    if (!unsaved.current) return true;
    unsaved.current = false;
    const status = await changeSetup(newest.current.id, {
      act: "save",
      page: pageOf(newest.current),
    });
    if (status !== 200) {
      unsaved.current = true;
      toast.error("Your last change wasn’t saved. Try again.", {
        id: "setup-save",
      });
    }
    setSaving(unsaved.current);
    return status === 200;
  }

  function write(part: Partial<Written>) {
    const next = {
      ...newest.current,
      ...part,
      waiting: newest.current.place !== "draft",
    };
    newest.current = next;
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
    const saved = change.act === "discard" || (await save());
    if (change.act === "discard") {
      clearTimeout(timer.current);
      unsaved.current = false;
      setSaving(false);
    }
    const status = saved ? await changeSetup(setup.id, change) : 0;
    setBusy(false);
    if (status !== 200) {
      if (saved) toast.error("That didn’t work. Try again.");
      return false;
    }
    router.refresh();
    return true;
  }

  return (
    <SetupContext.Provider
      value={{
        act,
        busy,
        edit: (on) => {
          setEditing(on);
          if (!on) void save().then(() => router.refresh());
          scrollTo({ top: 0, behavior: "smooth" });
        },
        editing,
        link: setLinking,
        linking,
        saving,
        send: useSetupSending(setup.items),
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

export const without = (items: ShownItem[], id: string) =>
  items.filter((one) => one.id !== id);
