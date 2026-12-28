"use client";

import { EyeOff, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CreatorHover } from "@/components/profile/CreatorCard";
import { SupporterName } from "@/components/support/SupporterName";
import { type SetupCardView, setupHref, setupName } from "@/lib/setups";
import { plainWords } from "./plain";
import { SetupWings } from "./SetupWings";
import "./setup.css";

export function SetupCard({
  action,
  byline = false,
  setup,
}: {
  action?: ReactNode;
  byline?: boolean;
  setup: SetupCardView;
}) {
  const said = plainWords(setup.words ?? setup.note);
  return (
    <li
      className="setup-card group/setup relative flex min-w-0 flex-col"
      data-hidden={setup.hidden || undefined}
    >
      <SetupWings
        className={setup.hidden ? "opacity-40" : undefined}
        works={setup.works}
      />
      <h3 className="mt-5 line-clamp-2 text-section leading-snug font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
        <Link
          className="text-ink outline-none group-hover/setup:text-accent before:absolute before:-inset-3 before:z-1 before:rounded-control focus-visible:before:ring-2 focus-visible:before:ring-accent"
          href={setupHref(setup.id, setup.name)}
        >
          {setupName(setup.name)}
        </Link>
      </h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-ui text-mute">
        {byline ? (
          <CreatorHover handle={setup.maker}>
            <Link
              className="relative z-2 text-ink/85 hover:text-accent"
              href={`/@${setup.maker}`}
              prefetch={false}
            >
              <SupporterName still style={setup.makerStyle}>
                {setup.maker}
              </SupporterName>
            </Link>
          </CreatorHover>
        ) : null}
        <span>{setup.count === 1 ? "1 work" : `${setup.count} works`}</span>
        {setup.isOwner && (setup.takedown || setup.place !== "listed") ? (
          <span className="flex items-center gap-1.5">
            <Lock aria-hidden="true" className="size-3.5" />
            {setup.takedown
              ? "Taken down"
              : setup.place === "draft"
                ? "Draft"
                : "Unlisted"}
          </span>
        ) : null}
        {setup.hidden ? (
          <span className="flex items-center gap-1.5">
            <EyeOff aria-hidden="true" className="size-3.5" /> Hidden here
          </span>
        ) : null}
      </p>
      {said ? (
        <p className="mt-2 line-clamp-3 text-ui leading-normal text-ink/80">
          {byline && setup.words ? `“${said}”` : said}
        </p>
      ) : null}
      {action ? <div className="relative z-2 mt-4">{action}</div> : null}
    </li>
  );
}

export const SETUP_CARDS =
  "m-0 grid list-none grid-cols-1 gap-x-12 gap-y-12 p-0 @xl:grid-cols-2 @4xl:grid-cols-3";
