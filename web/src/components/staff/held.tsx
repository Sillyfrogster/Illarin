"use client";

import { useQueryClient } from "@tanstack/react-query";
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
import { toast } from "@/components/ui/toast";
import type { Person } from "@/lib/api/staff";

const WAIT = 8000;
const TOAST = "staff-deed";

type Deed = {
  about: string;
  closes?: boolean;
  looks?: Partial<Person>;
  said: string;
  send: () => Promise<{ error?: string }>;
};

const HeldContext = createContext<{
  closing: number;
  hold: (deed: Deed) => void;
  isHeld: (about: string) => boolean;
  withHeld: (person: Person) => Person;
} | null>(null);

// a change waits a few seconds, so it can be undone before anyone is told about it
export function HeldProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [held, setHeld] = useState<Deed | null>(null);
  const waiting = useRef<{
    deed: Deed;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  const sendNow = useCallback(async () => {
    const now = waiting.current;
    if (!now) return;
    waiting.current = null;
    clearTimeout(now.timer);
    const { error } = await now.deed.send();
    if (error)
      toast.error(`That didn’t go through. ${error}`, {
        duration: 12_000,
        id: TOAST,
      });
    await client.invalidateQueries({ queryKey: ["staff"] });
    setHeld((still) => (still === now.deed ? null : still));
  }, [client]);

  const hold = useCallback(
    (deed: Deed) => {
      void sendNow();
      waiting.current = { deed, timer: setTimeout(sendNow, WAIT) };
      setHeld(deed);
      toast(deed.said, {
        action: {
          label: "Undo",
          onClick: () => {
            if (waiting.current?.deed !== deed) return;
            clearTimeout(waiting.current.timer);
            waiting.current = null;
            setHeld(null);
          },
        },
        duration: WAIT,
        id: TOAST,
      });
    },
    [sendNow],
  );

  useEffect(() => {
    const leave = () => void sendNow();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
      toast.dismiss(TOAST);
    };
  }, [sendNow]);

  const value = useMemo(
    () => ({
      closing: held?.closes ? 1 : 0,
      hold,
      isHeld: (about: string) => held?.about === about,
      withHeld: (person: Person) =>
        held?.about === person.handle ? { ...person, ...held.looks } : person,
    }),
    [held, hold],
  );
  return <HeldContext.Provider value={value}>{children}</HeldContext.Provider>;
}

export function useHeld() {
  const value = useContext(HeldContext);
  if (!value) throw new Error("useHeld must be used inside HeldProvider");
  return value;
}
