"use client";

import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useMemo, useState } from "react";
import { cn, focusRing } from "@/lib/cn";
import type { Choice, LoreEntry, Option } from "@/lib/page-view";
import { timing } from "@/lib/timing";
import { usePage } from "./page-context";
import { More, Section } from "./Section";

const ROWS = 7;
const NAMED = 8;

export function Choices({
  before,
  called,
  choices,
  id,
  off,
  on,
  title,
}: {
  before?: ReactNode;
  called: string;
  choices: Choice[];
  id: string;
  off: string;
  on: string;
  title: string;
}) {
  const { lore } = usePage().content;
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string>();
  const entries = useMemo(
    () => new Map(lore.map((one) => [one.id, one])),
    [lore],
  );
  const rows =
    all || choices.length < ROWS + 2 ? choices : choices.slice(0, ROWS);
  return (
    <Section
      action={
        <p className="flex gap-5 text-ui text-mute">
          <span className="flex items-center gap-2">
            <Dot on /> {on}
          </span>
          <span className="flex items-center gap-2">
            <Dot /> {off}
          </span>
        </p>
      }
      id={id}
      title={title}
    >
      {before}
      <dl className="runs options">
        {rows.map((choice) => (
          <Row
            choice={choice}
            entries={entries}
            key={choice.id}
            onPick={(id) => setPicked(id === picked ? undefined : id)}
            picked={picked}
          />
        ))}
      </dl>
      {rows.length < choices.length ? (
        <p className="border-t border-ink/12 pt-6">
          <More onClick={() => setAll(true)}>
            Show all {choices.length} {called}
          </More>
        </p>
      ) : null}
    </Section>
  );
}

function Dot({ on = false }: { on?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-on={on}
      className={cn(
        "dot inline-block size-2.5 shrink-0 rounded-full",
        on ? "bg-accent" : "border-[1.5px] border-ink/45",
      )}
    />
  );
}

function Row({
  choice,
  entries,
  onPick,
  picked,
}: {
  choice: Choice;
  entries: Map<string, LoreEntry>;
  onPick: (id: string) => void;
  picked?: string;
}) {
  const { open, opensEditor } = usePage();
  const [all, setAll] = useState(false);
  const { options } = choice;
  const shown =
    all || options.length < NAMED + 3 ? options : options.slice(0, NAMED);
  const opened = options.find((one) => one.id === picked);
  const entry = entries.get(opened?.entry ?? "");
  const about = opened?.about || entry?.gist;
  return (
    <div>
      <dt>
        <span className="font-semibold text-ink">{choice.name}</span>
        {choice.one ? (
          <span className="text-ui text-mute">Pick one</span>
        ) : null}
      </dt>
      <dd>
        {choice.about ? (
          <p className="mb-3 max-w-[34rem] leading-relaxed text-ink/75">
            {choice.about}
          </p>
        ) : null}
        {options.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0">
            {shown.map((one) => (
              <li className="min-w-0" key={one.id}>
                <Name
                  entry={entries.get(one.entry ?? "")}
                  on={one.id === picked}
                  onPick={onPick}
                  option={one}
                />
              </li>
            ))}
            {shown.length < options.length ? (
              <li className="py-1.5">
                <More onClick={() => setAll(true)}>
                  {options.length - shown.length} more
                </More>
              </li>
            ) : null}
          </ul>
        ) : null}
        <AnimatePresence initial={false} mode="wait">
          {opened ? (
            <motion.div
              animate={{ height: "auto", opacity: 1 }}
              className="overflow-hidden"
              exit={{ height: 0, opacity: 0 }}
              initial={{ height: 0, opacity: 0 }}
              key={opened.id}
              transition={timing.settle}
            >
              <div className="max-w-[40rem] pt-3 pb-1">
                {about ? (
                  <p className="line-clamp-4 leading-relaxed text-ink/80">
                    {about}
                  </p>
                ) : null}
                {entry ? (
                  <p className="mt-2">
                    <More onClick={() => open(entry.id)}>
                      {opensEditor ? "Edit the prompt" : "Read the prompt"}
                    </More>
                  </p>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </dd>
    </div>
  );
}

function Name({
  entry,
  on,
  onPick,
  option,
}: {
  entry?: LoreEntry;
  on: boolean;
  onPick: (id: string) => void;
  option: Option;
}) {
  const inside = (
    <>
      <Dot on={option.on} />
      <span className="truncate">{option.name}</span>
      <span className="sr-only">{option.on ? ", on" : ", off"}</span>
    </>
  );
  const look = cn(
    "flex max-w-full items-center gap-2.5 py-1.5 text-left",
    option.on ? "text-ink" : "text-ink/70",
  );
  if (!entry && !option.about) return <span className={look}>{inside}</span>;
  return (
    <button
      aria-expanded={on}
      className={cn(
        look,
        "cursor-pointer rounded-chip hover:text-accent aria-expanded:text-accent",
        focusRing,
      )}
      onClick={() => onPick(option.id)}
      type="button"
    >
      {inside}
    </button>
  );
}
