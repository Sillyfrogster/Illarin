"use client";

import { useEffect, useState } from "react";
import { Doorway } from "@/components/account/Doorway";
import { TALL } from "@/components/account/fields";
import type { Mood } from "@/components/brand/Butterfly";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { usePageFailure } from "@/lib/use-page-failure";

const ASK_MS = 5000;
const RETURN_MS = 700;

type Cause = "page" | "site" | "offline" | "back";

const SAID: Record<Cause, { line?: string; mood: Mood; title: string }> = {
  back: { mood: "carry", title: "Opening the page" },
  offline: {
    line: "This page opens by itself once you’re back.",
    mood: "shut",
    title: "You’re offline",
  },
  page: { mood: "rest", title: "This page didn’t load" },
  site: {
    line: "This page opens by itself once it is.",
    mood: "shut",
    title: "Illarin isn’t working right now",
  },
};

async function whatBroke(): Promise<Cause> {
  if (!navigator.onLine) return "offline";
  return api("GET", "/readyz", { cache: "no-store" }).then(
    ({ response }): Cause => (response.ok ? "page" : "site"),
    (): Cause => "site",
  );
}

// tells one broken page from the whole site being down, and reloads when that ends
function useCause() {
  const [cause, setCause] = useState<Cause>("page");
  useEffect(() => {
    let left = false;
    let next: ReturnType<typeof setTimeout>;
    async function ask(waiting: boolean) {
      const now = await whatBroke();
      if (left) return;
      if (now !== "page") {
        setCause(now);
        next = setTimeout(() => void ask(true), ASK_MS);
      } else if (waiting) {
        setCause("back");
        next = setTimeout(() => window.location.reload(), RETURN_MS);
      }
    }
    void ask(false);
    return () => {
      left = true;
      clearTimeout(next);
    };
  }, []);
  return cause;
}

export function Broken({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const cause = useCause();
  const code = usePageFailure(error);
  const { line, mood, title } = SAID[cause];
  return (
    <Doorway
      bare
      covers={[]}
      full={cause === "page" ? 0 : 1}
      line={line}
      mood={mood}
      title={title}
    >
      {cause === "page" ? (
        <>
          <Button className={TALL} onClick={retry} variant="primary">
            Try again
          </Button>
          <Button asChild className={TALL}>
            <a href="/browse">Browse</a>
          </Button>
          {code ? (
            <p className="text-center text-meta text-mute">{code}</p>
          ) : null}
        </>
      ) : null}
    </Doorway>
  );
}
