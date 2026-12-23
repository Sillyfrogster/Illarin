"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { HomeLook, HomeWork, HomeWorks } from "@/lib/home-works";
import { TYPE_PLURALS } from "@/lib/work-types";
import { Chat, PARTS, type Part } from "./Chat";

const SAYS: Record<Part, string> = {
  character: "Someone to talk to.",
  extension: "Adds features to the app.",
  lorebook: "Notes the AI checks as you chat.",
  preset: "Changes how the AI writes.",
  theme: "Changes how the app looks.",
};

export function Scene({
  examples,
  looks,
}: {
  examples: HomeWorks["examples"];
  looks: HomeLook[];
}) {
  const steps = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<{ look: number; part: Part }>({
    look: 0,
    part: "character",
  });

  useEffect(() => {
    const room = steps.current;
    if (!room) return;
    const line = window.matchMedia("(min-width: 64rem)").matches
      ? "-50% 0px -50% 0px"
      : "-80% 0px -19% 0px";
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const { look, part } = (target as HTMLElement).dataset;
          setNow((last) => ({
            look: look ? Number(look) : last.look,
            part: part as Part,
          }));
        }
      },
      { rootMargin: line },
    );
    for (const stop of room.querySelectorAll("[data-part]")) seen.observe(stop);
    return () => seen.disconnect();
  }, []);

  const parts = PARTS.filter((part) => part !== "theme" || looks.length);
  const shown = looks[now.look];
  return (
    <div className="scene" id="kinds">
      <div className="scene-chat">
        <Chat look={now.look} looks={looks} part={now.part} />
      </div>
      <div ref={steps}>
        {parts.map((part) =>
          part === "theme" ? (
            <section className="scene-looks" key={part}>
              <div className="scene-words" data-on={now.part === part}>
                <Words part={part} works={[]}>
                  {shown ? (
                    <Link
                      className="text-ui text-mute hover:text-ink hover:underline"
                      href={shown.href}
                      prefetch={false}
                    >
                      <span className="font-medium text-ink">{shown.name}</span>{" "}
                      by {shown.creator}
                    </Link>
                  ) : null}
                </Words>
              </div>
              <div aria-hidden="true" className="scene-stops">
                {looks.map((look, index) => (
                  <span data-look={index} data-part={part} key={look.href} />
                ))}
              </div>
            </section>
          ) : (
            <section
              className="scene-step"
              data-on={now.part === part}
              data-part={part}
              key={part}
            >
              <div className="scene-words">
                <Words part={part} works={examples[part] ?? []} />
              </div>
            </section>
          ),
        )}
      </div>
    </div>
  );
}

function Words({
  children,
  part,
  works,
}: {
  children?: ReactNode;
  part: Part;
  works: HomeWork[];
}) {
  return (
    <>
      <h2 className="text-display font-semibold tracking-[-0.03em] text-ink">
        {TYPE_PLURALS[part]}
      </h2>
      <p className="text-lede text-ink/80">{SAYS[part]}</p>
      {children}
      {works.length ? (
        <ul className="m-0 mt-2 flex list-none gap-2 p-0">
          {works.map((work) => (
            <li key={work.id}>
              <Link
                aria-label={`${work.name} by ${work.creator}`}
                className="scene-work"
                href={work.href}
                prefetch={false}
                title={work.name}
              >
                {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                <img alt="" loading="lazy" src={work.cover} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Button asChild className="mt-3 w-fit">
        <Link href={`/browse?type=${part}`}>
          Browse {TYPE_PLURALS[part].toLowerCase()}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </>
  );
}
