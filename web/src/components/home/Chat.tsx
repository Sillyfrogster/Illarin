"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { wingMask } from "@/components/brand/wing-mask";
import { TypeMark } from "@/components/browse/TypeMark";
import type { BrowseType } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import type { HomeLook } from "@/lib/home-works";

export const PARTS = [
  "character",
  "lorebook",
  "preset",
  "theme",
  "extension",
] as const satisfies BrowseType[];
export type Part = (typeof PARTS)[number];

const EASE = [0.22, 1, 0.36, 1] as const;
const ABOUT = ["Night librarian", "Has the only key", "Hates small talk"];
const WHO = ["She", "I"] as const;
const LENGTHS = ["Short", "Long"] as const;

type Told = { who: (typeof WHO)[number]; length: (typeof LENGTHS)[number] };

const LOCKED = '"It’s been locked since the flood. My brother had the key."';
const REPLIES: Record<Told["who"], Record<Told["length"], string[]>> = {
  She: {
    Short: ["She turns a page.", LOCKED],
    Long: [
      "She turns a page, then stops with one finger on the line.",
      LOCKED,
      "The lamp hisses between them. She doesn’t look up.",
      '"He went to ring the bell. I’ve kept the desk since."',
    ],
  },
  I: {
    Short: ["I turn a page.", LOCKED],
    Long: [
      "I turn a page, then stop with one finger on the line.",
      LOCKED,
      "The lamp hisses between us. I don’t look up.",
      '"He went to ring the bell. I’ve kept the desk since."',
    ],
  },
};

// one of the preset's switches turns by itself, so the reply is seen to change
export function Chat({
  look,
  looks,
  part,
}: {
  look: number;
  looks: HomeLook[];
  part: Part;
}) {
  const at = PARTS.indexOf(part);
  const [told, setTold] = useState<Told>({ who: "She", length: "Short" });
  const touched = useRef(false);
  const still = useReducedMotion();

  useEffect(() => {
    if (touched.current) return;
    if (at !== 2) {
      setTold({ who: "She", length: "Short" });
      return;
    }
    const turn = setTimeout(
      () => setTold({ who: "She", length: "Long" }),
      still ? 0 : 900,
    );
    return () => clearTimeout(turn);
  }, [at, still]);

  const change = (next: Partial<Told>) => {
    touched.current = true;
    setTold((now) => ({ ...now, ...next }));
  };

  return (
    <div className="chat" data-part={part}>
      <header className="chat-head">
        <AnimatePresence initial={false}>
          {at > 0 ? (
            <motion.span
              animate={{ opacity: 1 }}
              className="flex items-center gap-3"
              exit={{ opacity: 0 }}
              initial={{ opacity: 0 }}
              key="who"
            >
              {/* biome-ignore lint/performance/noImgElement: The picture is stored in the size used here. */}
              <motion.img
                alt=""
                className="size-9 rounded-full object-cover"
                layoutId="chat-face"
                src="/home/sample-chat.webp"
                transition={{ duration: still ? 0 : 0.6, ease: EASE }}
              />
              <span className="text-article font-semibold text-ink">
                Selene
              </span>
            </motion.span>
          ) : null}
        </AnimatePresence>
        <span aria-hidden="true" className="ml-auto flex gap-1.5">
          {PARTS.map((one, index) => (
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full transition-colors duration-300",
                index === at
                  ? "bg-action text-on-accent"
                  : index < at
                    ? "bg-accent-wash text-accent"
                    : "bg-fill text-mute/60",
              )}
              key={one}
            >
              <TypeMark className="size-4" type={one} />
            </span>
          ))}
        </span>
      </header>

      <div className="chat-log">
        {at === 0 ? (
          <div className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-4">
            {/* biome-ignore lint/performance/noImgElement: The picture is stored in the size used here. */}
            <motion.img
              alt="Selene, the sample character"
              className="size-32 rounded-[22px] object-cover sm:size-48"
              layoutId="chat-face"
              src="/home/sample-chat.webp"
              transition={{ duration: still ? 0 : 0.6, ease: EASE }}
            />
            <motion.div className="pb-1" layout="position">
              <p className="text-title font-semibold text-ink">Selene</p>
              {ABOUT.map((line) => (
                <p
                  className="text-article leading-relaxed text-mute"
                  key={line}
                >
                  {line}
                </p>
              ))}
            </motion.div>
          </div>
        ) : null}
        <Said>
          <Told
            lines={[
              "The library closed at midnight. Selene has the only key, and it is ten past.",
              '"You’re late. I kept the lamp on anyway."',
            ]}
          />
        </Said>
        <AnimatePresence initial={false} mode="popLayout">
          {at >= 1 ? (
            <Said key="ask" mine>
              Is there a way into the{" "}
              <mark className="chat-key">bell tower</mark>?
            </Said>
          ) : null}
          {at >= 1 ? (
            <motion.div
              animate={{ opacity: at > 1 ? 0.55 : 1, x: 0 }}
              className="chat-note"
              exit={{ opacity: 0, x: 24 }}
              initial={{ opacity: 0, x: 36 }}
              key="note"
              layout="position"
              transition={{ delay: 0.25, duration: 0.5, ease: EASE }}
            >
              <TypeMark
                className="mt-0.5 size-4 shrink-0 text-accent"
                type="lorebook"
              />
              <span>
                <span className="font-semibold text-ink">Bell tower. </span>
                Locked since the flood. Selene’s brother went up and never came
                down.
              </span>
            </motion.div>
          ) : null}
          {at >= 1 ? (
            <Said delay={0.55} key="reply">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  animate={{ opacity: 1 }}
                  className="block"
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  initial={{ opacity: 0 }}
                  key={`${told.who}${told.length}`}
                  transition={{ delay: 0.1, duration: 0.3 }}
                >
                  <Told lines={REPLIES[told.who][told.length]} />
                </motion.span>
              </AnimatePresence>
            </Said>
          ) : null}
          {at >= 4 ? (
            <Said key="try" mine>
              I try the door.
            </Said>
          ) : null}
          {at >= 4 ? <Dice key="dice" still={Boolean(still)} /> : null}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {at === 2 ? (
          <motion.div
            animate={{ y: 0, opacity: 1 }}
            className="chat-switches"
            exit={{ y: 24, opacity: 0 }}
            initial={{ y: 40, opacity: 0 }}
            key="switches"
            transition={{ duration: 0.45, ease: EASE }}
          >
            <Switches
              label="Point of view"
              name="who"
              onPick={(who) => change({ who })}
              options={WHO}
              value={told.who}
            />
            <Switches
              label="Replies"
              name="length"
              onPick={(length) => change({ length })}
              options={LENGTHS}
              value={told.length}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {part === "theme" ? <Looks at={look} looks={looks} /> : null}
    </div>
  );
}

function Said({
  children,
  delay = 0,
  mine = false,
  ref,
}: {
  children: ReactNode;
  delay?: number;
  mine?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className={cn("chat-said", mine && "chat-mine")}
      exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
      initial={{ opacity: 0, y: 22 }}
      layout="position"
      ref={ref}
      transition={{ delay, duration: 0.45, ease: EASE, layout: { delay: 0 } }}
    >
      {children}
    </motion.div>
  );
}

function Told({ lines }: { lines: string[] }) {
  return lines.map((line) => (
    <span
      className={line.startsWith('"') ? "text-ink" : "text-mute italic"}
      key={line}
    >
      {line}{" "}
    </span>
  ));
}

function Switches<T extends string>({
  label,
  name,
  onPick,
  options,
  value,
}: {
  label: string;
  name: string;
  onPick: (next: T) => void;
  options: readonly T[];
  value: T;
}) {
  return (
    <fieldset className="m-0 flex items-center gap-3 border-0 p-0">
      <legend className="float-left text-ui text-mute">{label}</legend>
      <span className="flex rounded-control bg-field p-1">
        {options.map((option) => (
          <button
            aria-pressed={option === value}
            className={cn(
              "relative isolate min-h-8 cursor-pointer rounded-[6px] px-3.5 text-ui font-medium transition-colors",
              option === value ? "text-on-accent" : "text-mute hover:text-ink",
              focusRing,
            )}
            key={option}
            onClick={() => onPick(option)}
            type="button"
          >
            {option === value ? (
              <motion.span
                className="absolute inset-0 -z-1 rounded-[6px] bg-action"
                layoutId={`switch-${name}`}
                transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
              />
            ) : null}
            {option}
          </button>
        ))}
      </span>
    </fieldset>
  );
}

const EASY = 11;
const FIRST_ROLL = 17;

function Dice({
  ref,
  still,
}: {
  ref?: React.Ref<HTMLDivElement>;
  still: boolean;
}) {
  const [roll, setRoll] = useState({ count: 0, value: FIRST_ROLL });
  const opens = roll.value >= EASY;
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-3"
      exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
      initial={{ opacity: 0, y: 22 }}
      layout="position"
      ref={ref}
      transition={{ delay: 0.25, duration: 0.45, ease: EASE }}
    >
      <button
        aria-label={`Rolled ${roll.value} of 20. Roll again`}
        className={cn(
          "group flex w-fit cursor-pointer items-center gap-3 self-end rounded-[14px] bg-action py-2 pr-4 pl-2.5 text-on-accent",
          focusRing,
        )}
        onClick={() =>
          setRoll(({ count }) => ({
            count: count + 1,
            value: 1 + Math.floor(Math.random() * 20),
          }))
        }
        type="button"
      >
        <motion.span
          animate={{ rotate: 0, scale: 1 }}
          className="chat-die"
          initial={still ? false : { rotate: -200, scale: 0.5 }}
          key={roll.count}
          transition={{ type: "spring", duration: 0.8, bounce: 0.4 }}
        >
          {roll.value}
        </motion.span>
        <span className="text-ui font-medium">Roll again</span>
      </button>
      <div className="chat-said">
        <Told
          lines={
            opens
              ? ["The lock gives.", '"That door hasn’t opened in nine years."']
              : ["The lock holds.", '"Told you. Nine years."']
          }
        />
      </div>
    </motion.div>
  );
}

// each theme opens out of a wing over the one before it
function Looks({ at, looks }: { at: number; looks: HomeLook[] }) {
  const [under, setUnder] = useState<number>();
  const before = useRef<number>(undefined);
  useEffect(() => {
    setUnder(before.current);
    before.current = at;
  }, [at]);
  return (
    <div aria-hidden="true" className="absolute inset-0">
      {under !== undefined && under !== at ? (
        <Look look={looks[under]} />
      ) : null}
      <Look key={at} look={looks[at]} opening />
    </div>
  );
}

function Look({ look, opening }: { look?: HomeLook; opening?: boolean }) {
  const [open, setOpen] = useState(!opening);
  if (!look) return null;
  return (
    <picture
      className={cn("chat-look", !open && "chat-look-opening")}
      onAnimationEnd={() => setOpen(true)}
      style={open ? undefined : { maskImage: wingMask }}
    >
      <source media="(max-width: 40rem)" srcSet={look.phone} />
      <img alt="" src={look.desktop} />
    </picture>
  );
}
