"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Lock,
  MoreHorizontal,
  Paintbrush,
  PencilLine,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { THEMES } from "@/components/page-theme/themes";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import type { SavedStyle } from "@/lib/api/shapes";
import { cn, focusRing } from "@/lib/cn";
import { isWearing, savedFrom, wearing } from "@/lib/page-theme";
import { STYLE_SLOTS, SUPPORT_PAGE } from "@/lib/support";
import { Group } from "./controls";
import { fold } from "./glide";
import { Mini } from "./Mini";
import { PageProvider, usePage } from "./page-context";
import type { Saved } from "./use-saved-styles";

const NAME_LIMIT = 40;
const PLAIN = "plain";
const GRID = "m-0 grid list-none grid-cols-2 gap-x-4 gap-y-5 p-0";
const LINK = "text-accent underline-offset-4 hover:underline";
const TILE =
  "grid aspect-[16/10] w-full content-center justify-items-center gap-2 rounded-(--radius-control) px-3 text-center text-ui font-medium";

const slotOf = (id: string) =>
  document.querySelector(`[data-style="${id}"] [data-slot]`);

const settle = { duration: 0.32, ease: [0.22, 1, 0.36, 1] } as const;

export function SavedStyles({ saved }: { saved: Saved }) {
  const { change, content, pick, theme, view } = usePage();
  const [pressed, setPressed] = useState<string>();
  const [dropping, setDropping] = useState<SavedStyle>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: The page's new style is what ends the press.
  useEffect(() => setPressed(undefined), [theme]);
  const { failed, held, load } = saved;
  if (!held)
    return failed ? (
      <div className="grid justify-items-start gap-4">
        <p className="text-ui text-mute">Your styles didn’t load.</p>
        <Button onClick={() => void load()}>Try again</Button>
      </div>
    ) : null;

  const whole = view.type !== "profile";
  const { slots, styles } = held;
  const open = styles.filter((one) => !one.locked);
  const locked = styles.filter((one) => one.locked);
  const on = open.find((one) => isWearing(theme, one.style, whole))?.id;
  const dressing = open.find((one) => one.forNew);

  function save() {
    const id = crypto.randomUUID();
    const name = content.short.trim().slice(0, NAME_LIMIT) || "My style";
    const landed = fold(
      "save",
      () => saved.save({ id, name, style: savedFrom(theme, whole) }),
      () => slotOf(id),
    );
    if (!matchMedia("(pointer: fine)").matches) return;
    void landed.then(() => {
      const field = document.querySelector<HTMLInputElement>(
        `[data-style="${id}"] input`,
      );
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  function use(one: SavedStyle) {
    if (one.id === on) return;
    flushSync(() => {
      pick();
      setPressed(one.id);
    });
    change(wearing(theme, one.style, whole), slotOf(one.id) ?? undefined);
  }

  const saveOver = (one: SavedStyle) =>
    void fold(
      "save",
      () => saved.change(one.id, { style: savedFrom(theme, whole) }),
      () => slotOf(one.id),
    );

  const startWith = (id: string) => {
    if (id !== PLAIN) saved.change(id, { forNew: true });
    else if (dressing) saved.change(dressing.id, { forNew: false });
  };

  const cards = (some: SavedStyle[]) => (
    <AnimatePresence initial={false} mode="popLayout">
      {some.map((one) => (
        <motion.li
          className="min-w-0"
          data-style={one.id}
          exit={{ opacity: 0, scale: 0.85 }}
          key={one.id}
          layout="position"
          transition={settle}
        >
          <Card
            on={(pressed ?? on) === one.id}
            one={one}
            onDelete={() => setDropping(one)}
            onRename={(name) => saved.change(one.id, { name })}
            onSaveOver={() => saveOver(one)}
            onUse={() => use(one)}
            same={one.id === on}
          />
        </motion.li>
      ))}
    </AnimatePresence>
  );

  return (
    <>
      <Group
        name={
          <span className="flex items-baseline justify-between">
            Saved styles
            <span className="font-normal text-mute tabular-nums">
              {open.length} of {slots}
            </span>
          </span>
        }
      >
        {styles.length ? null : (
          <p className="-mt-1 mb-1 text-ui text-mute">
            {whole
              ? "Keep this page’s layout, letters and colors to use on your other works."
              : "Keep this page’s letters and colors to use on your works."}
          </p>
        )}
        <ul className={GRID}>
          {cards(open)}
          {styles.length < slots ? (
            <li>
              <button
                className={cn(
                  TILE,
                  "cursor-pointer bg-fill text-ink hover:bg-fill-hover disabled:cursor-default disabled:bg-fill/45 disabled:font-normal disabled:text-mute",
                  focusRing,
                )}
                disabled={Boolean(on)}
                onClick={save}
                type="button"
              >
                {on ? null : (
                  <Plus aria-hidden="true" className="size-5 text-accent" />
                )}
                {on ? "This page’s style is saved" : "Save this page’s style"}
              </button>
            </li>
          ) : null}
          {SUPPORT_PAGE && open.length === slots && !locked.length ? (
            <More held={slots} />
          ) : null}
        </ul>
      </Group>
      {open.length ? (
        <Group name="New uploads start with">
          <Select
            aria-label="New uploads start with"
            onValueChange={startWith}
            options={[
              { label: "The plain style", value: PLAIN },
              ...open.map(({ id, name }) => ({ label: name, value: id })),
            ]}
            value={dressing?.id ?? PLAIN}
          />
        </Group>
      ) : null}
      {locked.length ? (
        <Group name="Locked">
          <p className="-mt-1 mb-1 text-ui text-mute">
            {locked.length === 1 ? "This opens" : "These open"} again when you{" "}
            <Link className={LINK} href="/support">
              support Illarin
            </Link>
            .
          </p>
          <ul className={GRID}>{cards(locked)}</ul>
        </Group>
      ) : null}
      <AlertDialog
        onOpenChange={(next) => {
          if (!next) setDropping(undefined);
        }}
        open={Boolean(dropping)}
      >
        <AlertDialogContent>
          <AlertDialogTitle>Delete {dropping?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Pages that use it stay as they are.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel render={<Button />}>Keep it</AlertDialogCancel>
            <Button
              onClick={() => {
                if (dropping) saved.remove(dropping.id);
                setDropping(undefined);
              }}
              variant="stop"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function More({ held }: { held: number }) {
  const more = STYLE_SLOTS.supporter - held;
  if (more <= 0) return null;
  return (
    <li>
      <Link
        className={cn(
          TILE,
          "text-mute ring-1 ring-ink/12 ring-inset hover:bg-fill hover:text-ink",
          focusRing,
        )}
        href="/support"
      >
        <SupportButterfly className="w-9" months={1} />
        {more} more for supporters
      </Link>
    </li>
  );
}

function Card({
  on,
  onDelete,
  one,
  onRename,
  onSaveOver,
  onUse,
  same,
}: {
  on: boolean;
  onDelete: () => void;
  one: SavedStyle;
  onRename: (name: string) => void;
  onSaveOver: () => void;
  onUse: () => void;
  same: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  const renaming = useRef(false);
  return (
    <>
      <div className="relative">
        <span
          className={cn(
            "block transition-opacity duration-300",
            one.locked && "opacity-35 grayscale",
          )}
        >
          <Shown style={one.style} />
        </span>
        <button
          aria-label={`Use ${one.name}`}
          aria-pressed={on}
          className={cn(
            "absolute inset-0 cursor-pointer rounded-(--radius-control) ring-1 ring-ink/15 hover:ring-2 hover:ring-ink/50 disabled:pointer-events-none",
            on && "ring-2 ring-accent hover:ring-accent",
            focusRing,
          )}
          data-slot=""
          disabled={one.locked}
          onClick={onUse}
          type="button"
        />
        {one.locked ? (
          <Lock
            aria-label="Locked"
            className="pointer-events-none absolute inset-0 m-auto size-4 text-ink"
          />
        ) : null}
      </div>
      <div className="mt-1.5 -mr-1.5 flex items-center gap-1">
        {one.locked ? (
          <span className="min-w-0 flex-1 truncate text-ui text-mute">
            {one.name}
          </span>
        ) : (
          <input
            aria-label={`Name of ${one.name}`}
            className={cn(
              "-ml-1.5 h-8 w-full min-w-0 flex-1 truncate rounded-chip bg-transparent px-1.5 text-ui font-medium text-ink/85 hover:bg-fill focus:bg-fill",
              focusRing,
            )}
            defaultValue={one.name}
            key={one.name}
            maxLength={NAME_LIMIT}
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name && name !== one.name) onRename(name);
              else event.target.value = one.name;
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") event.currentTarget.value = one.name;
              if (event.key === "Escape" || event.key === "Enter")
                event.currentTarget.blur();
            }}
            ref={field}
          />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                aria-label={`More for ${one.name}`}
                className={cn(
                  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-chip text-mute hover:bg-fill hover:text-ink",
                  focusRing,
                )}
                type="button"
              />
            }
          >
            <MoreHorizontal aria-hidden="true" className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            finalFocus={() => {
              if (!renaming.current) return true;
              renaming.current = false;
              field.current?.select();
              return field.current;
            }}
          >
            {one.locked ? null : (
              <>
                <DropdownMenuItem disabled={same} onClick={onSaveOver}>
                  <Paintbrush aria-hidden="true" /> Replace with this page’s
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    renaming.current = true;
                  }}
                >
                  <PencilLine aria-hidden="true" /> Rename
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onClick={onDelete}>
              <Trash2 aria-hidden="true" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}

function Shown({ style }: { style: object }) {
  const page = usePage();
  const profile = page.view.type === "profile";
  const theme = wearing(page.theme, style, !profile);
  const wears = page.view.supportedMonths ? theme.worn : "none";
  if (profile || wears === "none")
    return (
      <PageProvider
        value={{
          ...page,
          theme: profile ? { ...theme, top: "banner" } : theme,
        }}
      >
        <Mini
          flip={theme.flip}
          layout={profile ? "banner" : theme.layout}
          style={theme.style}
        />
      </PageProvider>
    );
  const { Glimpse } = THEMES[wears];
  return (
    <PageProvider value={{ ...page, theme, wears }}>
      <Glimpse />
    </PageProvider>
  );
}
