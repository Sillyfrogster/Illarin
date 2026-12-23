"use client";

import { useEffect, useMemo, useState } from "react";
import type { LoreEntry } from "@/lib/page-view";
import type { Drawn, Written } from "@/lib/replies";

const LONGEST = 4000;

// a creator's pattern can run forever, so it runs apart from the page and is stopped if it does
export function useReplies(entries: LoreEntry[], sample?: string) {
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [done, setDone] = useState(false);
  const written = useMemo<Written>(
    () => ({
      prompts: entries
        .filter((one) => !one.script && one.text)
        .sort((a, b) => Number(b.on) - Number(a.on))
        .map((one) => one.text),
      sample,
      scripts: entries.flatMap(({ id, name, script }) =>
        script ? [{ id, name, script }] : [],
      ),
    }),
    [entries, sample],
  );
  useEffect(() => {
    if (!written.scripts.length && !written.sample) {
      setDrawn([]);
      setDone(true);
      return;
    }
    const all: Drawn[] = [];
    const worker = new Worker(new URL("./reply.worker.ts", import.meta.url));
    const finish = () => {
      worker.terminate();
      clearTimeout(late);
      setDrawn(all.sort((a, b) => b.rich - a.rich));
      setDone(true);
    };
    const late = setTimeout(finish, LONGEST);
    worker.onmessage = ({ data }: MessageEvent<Drawn | "done">) => {
      if (data === "done") finish();
      else all.push(data);
    };
    worker.onerror = finish;
    worker.postMessage(written);
    return () => {
      worker.terminate();
      clearTimeout(late);
    };
  }, [written]);
  return { drawn, done };
}
