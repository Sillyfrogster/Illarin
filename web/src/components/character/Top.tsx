"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn, focusRing } from "@/lib/cn";
import { tagSearchHref } from "@/lib/tag-search";
import { flight } from "@/lib/view-transitions";
import { workDisplayName } from "@/lib/work-name";
import { Art, crop, Face, ratioOf } from "./Art";
import { usePage } from "./page-context";

export type Fact = { label: string; value: string; to?: string };

const at = (place: number) => ({ "--at": place }) as CSSProperties;

type TopParts = {
  actions: ReactNode;
  children: ReactNode;
  creator: ReactNode;
  facts: Fact[];
  info: Ref<HTMLDivElement>;
};

// the opening can end before the page loads, so its animations are read instead of an end event
export function Top({ actions, children, creator, facts, info }: TopParts) {
  const { clear, editing, picture, source, theme, view } = usePage();
  const [opens, setOpens] = useState(() => flight.work !== view.id);
  const [opened, setOpened] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const running = layer.current?.getAnimations() ?? [];
    const done = () => {
      setOpens(false);
      setOpened(running.length > 0);
    };
    Promise.all(running.map((one) => one.finished)).then(done, done);
  }, []);
  const [cover] = view.pictures;
  const shown = picture(theme.top) ?? cover;
  const layout = shown ? theme.layout : "none";
  const face = layout === "banner" && shown !== cover ? cover : undefined;
  const ratio = shown ? ratioOf(shown, theme) : 1;
  const opening =
    opens &&
    clear &&
    !editing &&
    layout === "side" &&
    theme.style.frame === "none" &&
    theme.shape !== "circle";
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
          {children}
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
        data-opening={opening ? "true" : opened ? "done" : "false"}
        ref={info}
        style={style}
      >
        {shown ? <Art shown={shown} /> : null}
        {shown && opening ? (
          <div
            aria-hidden="true"
            className="opening motion-reduce:hidden"
            ref={layer}
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              className="size-full object-cover"
              fetchPriority="high"
              src={source(shown.url)}
              style={crop(theme, view)}
            />
          </div>
        ) : null}
        {face ? <Face picture={face} /> : null}
        <TopWords creator={creator} />
        <TopActs actions={actions} facts={facts} />
      </div>
      {children}
    </>
  );
}

function TopWords({ creator }: { creator: ReactNode }) {
  const { editing } = usePage();
  return (
    <div
      className="top-words glides box"
      style={{ "--part": "top-words" } as CSSProperties}
    >
      <div className="top-fit">
        <div className="follow-in top-line" style={at(0)}>
          {creator}
        </div>
        <Name />
        <Summary />
        <Tags />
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

function EditName() {
  const { pick, picked } = usePage();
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
      {name.split(/\s+/).map((word, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: A name keeps its words in order.
        <span key={index}>
          {index ? " " : null}
          <span className="name-word">
            <span style={at(index)}>{word}</span>
          </span>
        </span>
      ))}
    </h1>
  );
}

function Summary() {
  const { premise } = usePage().character;
  if (!premise) return null;
  return (
    <p
      className={cn(
        "top-line follow-in line-clamp-6 max-w-[40rem] leading-normal text-pretty text-ink/85",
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
            href={tagSearchHref(tag.value)}
            prefetch={false}
          >
            {tag.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Facts({ facts }: { facts: Fact[] }) {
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
