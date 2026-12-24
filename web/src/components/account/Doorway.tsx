"use client";

import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { Butterfly, type Mood } from "@/components/brand/Butterfly";
import { Shell } from "@/components/layout/Shell";
import type { HomeWork } from "@/lib/home-works";

export function Doorway({
  bare = false,
  children,
  covers,
  full = 1,
  line,
  mood = "rest",
  title,
}: {
  bare?: boolean;
  children?: ReactNode;
  covers: HomeWork[];
  full?: number;
  line?: ReactNode;
  mood?: Mood;
  title: string;
}) {
  const stage = useRef<HTMLElement>(null);
  const [turn, setTurn] = useState(0);
  const worn = bare ? undefined : covers[turn % (covers.length || 1)];
  const after = bare ? undefined : covers[(turn + 1) % (covers.length || 1)];

  return (
    <section
      className="relative isolate flex min-h-[calc(100svh-var(--header-height))] flex-col"
      ref={stage}
    >
      <Butterfly
        full={full}
        mood={mood}
        onTurn={
          !bare && covers.length > 1
            ? () => setTurn((now) => now + 1)
            : undefined
        }
        perch="door"
        picture={worn?.cover}
        stage={stage}
      />
      {after ? <link as="image" href={after.cover} rel="preload" /> : null}
      <Shell className="flex flex-1 flex-col items-center pt-6 pb-16 sm:pt-10">
        <div
          className="h-40 w-full shrink-0 sm:h-[min(17rem,30svh)]"
          data-perch=""
        />
        <p className="mt-2 min-h-5 text-center text-meta text-mute">
          {worn && full > 0 ? (
            <Link
              className="hover:text-ink hover:underline"
              href={worn.href}
              target="_blank"
            >
              {worn.name} by {worn.creator}
            </Link>
          ) : null}
        </p>
        <div className="mt-4 w-full max-w-88">
          <h1 className="text-center text-title sm:-mx-10 font-semibold tracking-[-0.03em] text-balance text-ink">
            {title}
          </h1>
          {line ? (
            <div className="mt-2 text-center text-ui text-balance wrap-anywhere text-mute">
              {line}
            </div>
          ) : null}
          {children ? <div className="mt-7 grid gap-5">{children}</div> : null}
        </div>
      </Shell>
    </section>
  );
}
