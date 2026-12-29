"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode, Ref } from "react";
import { flushSync } from "react-dom";
import { BLURB_LIMIT, NAME_LIMIT, TAGS_FIELD } from "@/components/owner/limits";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { tagHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { workDisplayName } from "@/lib/work-name";
import { Art, Face, ratioOf } from "./Art";
import { Editable } from "./Editable";
import { Looks, useLookEditor } from "./Looks";
import { usePage } from "./page-context";

export type Fact = { label: string; value: string; to?: string };

const at = (place: number) => ({ "--at": place }) as CSSProperties;

export type TopParts = {
  actions: ReactNode;
  children: ReactNode;
  closing?: ReactNode;
  creator: ReactNode;
  facts: Fact[];
  info: Ref<HTMLDivElement>;
};

export function Top({
  actions,
  children,
  closing,
  creator,
  facts,
  info,
}: TopParts) {
  const { editing, looks, picture, theme, view } = usePage();
  const editsLooks = Boolean(useLookEditor());
  const [cover] = view.pictures;
  const shown = picture(theme.top) ?? cover;
  const layout = shown ? theme.layout : "none";
  const face = layout === "banner" && shown !== cover ? cover : undefined;
  const ratio = shown ? ratioOf(shown, theme) : 1;
  const style = {
    "--ratio": ratio,
    "--even": Math.sqrt(ratio / 0.7).toFixed(3),
    "--size": theme.size / 100,
  } as CSSProperties;
  if (layout === "sidebar" && shown)
    return (
      <div className="shelf" data-flip={theme.flip} ref={info} style={style}>
        <div className="shelf-side">
          <Art shown={shown} />
          <TopActs actions={actions} facts={facts} />
        </div>
        <div className="shelf-main">
          <TopWords creator={creator} />
          <Looks />
          {children}
          {closing}
        </div>
      </div>
    );
  return (
    <>
      <div
        className="top"
        data-face={Boolean(face)}
        data-flip={theme.flip}
        data-layout={layout}
        data-looks={editing ? editsLooks : looks.length > 0}
        ref={info}
        style={style}
      >
        {shown ? (
          <>
            <Art shown={shown} />
            <Looks />
          </>
        ) : null}
        {face ? <Face picture={face} /> : null}
        <TopWords creator={creator} />
        <TopActs actions={actions} facts={facts} />
      </div>
      {children}
      {closing}
    </>
  );
}

function TopWords({ creator }: { creator: ReactNode }) {
  const { content, editing, Lead, pick, writing } = usePage();
  return (
    <div
      className="top-words glides box"
      style={{ "--part": "top-words" } as CSSProperties}
    >
      <div className={cn("top-fit", writing && "live relative z-4")}>
        <div className="follow-in top-line" style={at(0)}>
          {creator}
        </div>
        <Name />
        <EditableBlurb>
          {content.premise ? <Summary premise={content.premise} /> : null}
        </EditableBlurb>
        <Editable
          label="tags"
          onEdit={() => {
            flushSync(() => pick("title"));
            document.getElementById(TAGS_FIELD)?.focus();
          }}
        >
          <Tags />
        </Editable>
        {Lead ? (
          <div className="follow-in top-line" style={at(3)}>
            <Lead />
          </div>
        ) : null}
      </div>
      {editing ? <EditName /> : null}
    </div>
  );
}

function TopActs({ actions, facts }: Pick<TopParts, "actions" | "facts">) {
  return (
    <div
      className="top-acts glides box"
      style={{ "--part": "top-acts" } as CSSProperties}
    >
      <div className="follow-in" style={at(4)}>
        {actions}
      </div>
      <Facts facts={facts} />
    </div>
  );
}

export function EditName() {
  const { pick, picked, writing } = usePage();
  if (writing) return null;
  return (
    <button
      aria-label="Edit the title"
      aria-pressed={picked === "title"}
      className="hold absolute -inset-3 z-3 cursor-pointer"
      onClick={() => pick("title")}
      type="button"
    />
  );
}

// sized so the longest word fits the space the layout gives it, whatever the font
function Name() {
  const { theme, view } = usePage();
  const name = workDisplayName(view.name);
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  const most = name.length < 15 ? 6 : name.length < 27 ? 4.75 : 3.25;
  const fit = Math.min(150 / longest, name.length < 15 ? 15 : 11);
  return (
    <h1
      className="name dress-name leading-[1.04] tracking-[-0.03em] text-balance text-ink [overflow-wrap:anywhere]"
      style={
        {
          "--fit": `${fit.toFixed(2)}cqi`,
          "--most": `${((most * theme.titleSize) / 100).toFixed(2)}rem`,
        } as CSSProperties
      }
    >
      <EditableName>
        {name.split(/\s+/).map((word, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: A name keeps its words in order.
          <span key={index}>
            {index ? " " : null}
            <span className="name-word">
              <span style={at(index)}>{word}</span>
            </span>
          </span>
        ))}
      </EditableName>
    </h1>
  );
}

export function EditableName({ children }: { children: ReactNode }) {
  const owner = useMaybeOwner();
  return (
    <Editable
      label="name"
      own={
        owner
          ? {
              value: owner.words.name,
              write: (name) =>
                name.trim() && owner.write({ name: name.slice(0, NAME_LIMIT) }),
            }
          : undefined
      }
      single
    >
      {children}
    </Editable>
  );
}

export function EditableBlurb({ children }: { children: ReactNode }) {
  const owner = useMaybeOwner();
  const blurb = owner?.words.blurb ?? "";
  return (
    <Editable
      add={children ? undefined : "Short description"}
      label="short description"
      own={
        owner
          ? {
              value: blurb,
              write: (text) =>
                owner.write({ blurb: text.slice(0, BLURB_LIMIT) }),
            }
          : undefined
      }
    >
      {children}
    </Editable>
  );
}

function Summary({ premise }: { premise: string }) {
  return (
    <p
      className={cn(
        "top-line follow-in line-clamp-8 max-w-[40rem] leading-normal text-pretty whitespace-pre-line text-ink/85",
        premise.length < 170 ? "text-[1.25rem]" : "text-[1.0625rem]",
      )}
      style={at(2)}
    >
      {premise}
    </p>
  );
}

function Tags() {
  const { tags } = usePage().view;
  if (!tags.length) return null;
  return (
    <ul
      className="top-line follow-in m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-ui"
      style={at(3)}
    >
      {tags.map((tag) => (
        <li key={tag.value}>
          <Link
            className={cn(
              "text-mute hover:text-ink hover:underline",
              focusRing,
            )}
            href={tagHref(tag.value)}
            prefetch={false}
          >
            {tag.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Facts({ facts }: { facts: Fact[] }) {
  if (!facts.length) return null;
  return (
    <ul className="facts m-0 list-none p-0">
      {facts.map((fact, index) => {
        const inside = (
          <>
            <span className="fact-value font-semibold text-ink tabular-nums">
              {fact.value}
            </span>
            <span className="text-meta text-mute">{fact.label}</span>
          </>
        );
        return (
          <li
            className="follow-in"
            key={fact.label}
            style={at(5 + index * 0.6)}
          >
            {fact.to ? (
              <a
                className={cn(
                  "fact rounded-chip [&:hover_span]:text-accent",
                  focusRing,
                )}
                href={`#${fact.to}`}
              >
                {inside}
              </a>
            ) : (
              <span className="fact">{inside}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
