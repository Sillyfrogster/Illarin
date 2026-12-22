"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Paintbrush, RotateCcw, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn, focusRing } from "@/lib/cn";
import {
  BRAND_TONE,
  type Dress,
  dressStyle,
  FRAMES,
  GROUNDS,
  LAYOUTS,
  LETTERINGS,
  PATTERNS,
  type Tone,
} from "@/lib/dress";
import type { StageView } from "@/lib/work-view";
import { WorkStage } from "./WorkStage";

export function DressRoom({
  actions,
  children,
  creator,
  initial,
  view,
}: {
  actions: ReactNode;
  children: ReactNode;
  creator: ReactNode;
  initial: Dress;
  view: StageView;
}) {
  const [dress, setDress] = useState(initial);
  const [open, setOpen] = useState(false);
  const key = `illarin-look-${view.id}`;
  const tones = [...view.tones, BRAND_TONE];

  useEffect(() => {
    const kept = localStorage.getItem(key);
    if (kept) setDress({ ...initial, ...JSON.parse(kept) });
  }, [initial, key]);

  function change(part: Partial<Dress>) {
    const next = { ...dress, ...part };
    setDress(next);
    localStorage.setItem(key, JSON.stringify(next));
  }

  return (
    <div
      className="bg-field transition-colors duration-300"
      style={dressStyle(dress, tones)}
    >
      <WorkStage
        actions={actions}
        creator={creator}
        dress={dress}
        view={view}
      />
      {children}
      <div className="fixed right-5 bottom-5 z-70 max-sm:right-3 max-sm:bottom-3">
        {open ? null : (
          <Button
            className="h-11 px-5 shadow-popover"
            onClick={() => setOpen(true)}
          >
            <Paintbrush aria-hidden="true" /> Change the look
          </Button>
        )}
      </div>
      <AnimatePresence>
        {open ? (
          <motion.aside
            animate={{ x: 0, opacity: 1 }}
            aria-label="Change the look"
            className="fixed top-16 right-4 bottom-4 z-75 flex w-84 flex-col overflow-y-auto overscroll-contain rounded-art bg-plane p-5 shadow-popover max-sm:inset-x-2 max-sm:top-auto max-sm:h-[56svh] max-sm:w-auto"
            exit={{ x: 32, opacity: 0 }}
            initial={{ x: 32, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lede font-semibold text-ink">Look</h2>
              <Button
                aria-label="Close"
                onClick={() => setOpen(false)}
                size="icon"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <Part name="Color">
              <div className="flex flex-wrap gap-2.5">
                {tones.map((tone, at) => (
                  <Swatch
                    here={dress.tone === at}
                    key={`${tone.hue}-${tone.chroma}`}
                    label={
                      at === tones.length - 1
                        ? "Illarin violet"
                        : `Cover color ${at + 1}`
                    }
                    onClick={() => change({ tone: at })}
                    tone={tone}
                  />
                ))}
              </div>
            </Part>
            <Part name="Lettering">
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(LETTERINGS).map(([value, face]) => (
                  <Choice
                    here={dress.lettering === value}
                    key={value}
                    label={face.label}
                    onClick={() =>
                      change({ lettering: value as Dress["lettering"] })
                    }
                  >
                    <span
                      className="text-[1.5rem] leading-none"
                      style={{
                        fontFamily: face.family,
                        fontWeight: face.weight,
                      }}
                    >
                      Aa
                    </span>
                  </Choice>
                ))}
              </div>
            </Part>
            <Part name="Frame">
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(FRAMES).map(([value, label]) => (
                  <Choice
                    here={dress.frame === value}
                    key={value}
                    label={label}
                    onClick={() => change({ frame: value as Dress["frame"] })}
                  >
                    <span className="grid h-28 place-items-center [zoom:0.5]">
                      <span className="dress-frame block" data-frame={value}>
                        <span className="art block h-12 w-14 bg-accent" />
                      </span>
                    </span>
                  </Choice>
                ))}
              </div>
            </Part>
            <Part name="Pattern">
              <div className="grid grid-cols-4 gap-2">
                {Object.entries(PATTERNS).map(([value, label]) => (
                  <Choice
                    here={dress.pattern === value}
                    key={value}
                    label={label}
                    onClick={() =>
                      change({ pattern: value as Dress["pattern"] })
                    }
                  >
                    <span
                      className={cn(
                        "block h-24 w-full [zoom:0.45]",
                        value !== "none" && "dress-pattern !bg-accent",
                      )}
                      data-pattern={value}
                    />
                  </Choice>
                ))}
              </div>
            </Part>
            <Part name="Background">
              <Words
                choices={GROUNDS}
                onPick={(ground) => change({ ground })}
                value={dress.ground}
              />
            </Part>
            <Part name="Layout">
              <Words
                choices={LAYOUTS}
                onPick={(layout) => change({ layout })}
                value={dress.layout}
              />
            </Part>
            <Button
              className="mt-6 self-start"
              onClick={() => {
                localStorage.removeItem(key);
                setDress(initial);
              }}
              size="compact"
              variant="ghost"
            >
              <RotateCcw aria-hidden="true" /> Start over
            </Button>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Part({ children, name }: { children: ReactNode; name: string }) {
  return (
    <fieldset className="m-0 mt-6 min-w-0 border-0 p-0">
      <legend className="mb-2.5 text-ui font-medium text-ink">{name}</legend>
      {children}
    </fieldset>
  );
}

function Swatch({
  here,
  label,
  onClick,
  tone,
}: {
  here: boolean;
  label: string;
  onClick: () => void;
  tone: Tone;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={here}
      className={cn(
        "size-9 cursor-pointer rounded-full ring-offset-3 ring-offset-plane",
        focusRing,
        here && "ring-2 ring-ink",
      )}
      onClick={onClick}
      style={{
        background: `oklch(0.62 ${Math.min(tone.chroma, 0.19)} ${tone.hue})`,
      }}
      type="button"
    />
  );
}

function Choice({
  children,
  here,
  label,
  onClick,
}: {
  children: ReactNode;
  here: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={here}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-center justify-end gap-2 overflow-hidden rounded-control bg-fill px-1.5 pt-3 pb-2 text-meta text-mute transition-colors duration-100 hover:bg-fill-hover hover:text-ink aria-pressed:bg-accent-wash aria-pressed:text-ink",
        focusRing,
      )}
      onClick={onClick}
      type="button"
    >
      {children}
      <span className="truncate">{label}</span>
    </button>
  );
}

function Words<T extends string>({
  choices,
  onPick,
  value,
}: {
  choices: Record<T, string>;
  onPick: (value: T) => void;
  value: T;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {(Object.entries(choices) as [T, string][]).map(([key, label]) => (
        <button
          aria-pressed={value === key}
          className={cn(
            "min-h-control cursor-pointer rounded-control bg-fill px-2 py-2 text-meta leading-tight text-mute hover:bg-fill-hover hover:text-ink aria-pressed:bg-accent-wash aria-pressed:text-ink",
            focusRing,
          )}
          key={key}
          onClick={() => onPick(key)}
          type="button"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
