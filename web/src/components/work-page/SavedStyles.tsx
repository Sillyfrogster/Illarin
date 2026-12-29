"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  FileUp,
  Lock,
  MoreHorizontal,
  Paintbrush,
  PencilLine,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { THEMES } from "@/components/page-theme/themes";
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
const FREE = STYLE_SLOTS.free;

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
  const whole = view.type !== "profile";
  const styles = held?.styles ?? [];
  const slots = held?.slots ?? FREE;
  const locked = styles.filter((one) => one.locked).length;
  const full = styles.length >= slots;
  const on = styles.find(
    (one) => !one.locked && isWearing(theme, one.style, whole),
  )?.id;
  const dressing = styles.find((one) => one.forNew && !one.locked);
  const empty = Math.max(
    0,
    slots > FREE ? Math.min(1, slots - styles.length) : slots - styles.length,
  );
  const shownEmpty = Math.max(empty, FREE - styles.length);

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

  return (
    <Group
      name={
        <span className="flex min-h-control-compact items-center justify-between gap-3">
          Saved styles
          <Button
            disabled={!held || full || Boolean(on)}
            onClick={save}
            size="compact"
          >
            {on ? "Saved" : "Save this style"}
          </Button>
        </span>
      }
    >
      {failed && !held ? (
        <p className="flex items-center justify-between text-ui text-mute">
          Your styles didn’t load.
          <Button onClick={() => void load()} size="compact">
            Try again
          </Button>
        </p>
      ) : (
        <motion.ul
          className="-mx-5 m-0 flex list-none snap-x scroll-px-5 gap-2.5 overflow-x-auto px-5 py-1 [scrollbar-width:thin]"
          layoutScroll
        >
          <AnimatePresence initial={false} mode="popLayout">
            {styles.map((one) => (
              <motion.li
                className="w-[calc((100%-1.25rem)/3)] shrink-0 snap-start"
                data-style={one.id}
                exit={{ opacity: 0, scale: 0.8 }}
                key={one.id}
                layout="position"
                transition={settle}
              >
                <Card
                  on={(pressed ?? on) === one.id}
                  one={one}
                  onDelete={() => setDropping(one)}
                  onNew={() => saved.change(one.id, { forNew: !one.forNew })}
                  onRename={(name) => saved.change(one.id, { name })}
                  onSaveOver={() => saveOver(one)}
                  onUse={() => use(one)}
                  same={one.id === on}
                />
              </motion.li>
            ))}
          </AnimatePresence>
          {Array.from({ length: shownEmpty }, (_, at) => (
            <li
              aria-hidden="true"
              className="w-[calc((100%-1.25rem)/3)] shrink-0"
              // biome-ignore lint/suspicious/noArrayIndexKey: Empty slots are all alike.
              key={at}
            >
              <span className="block aspect-[16/10] rounded-(--radius-control) bg-fill/45" />
            </li>
          ))}
        </motion.ul>
      )}
      <Line
        dressing={dressing}
        full={full}
        held={Boolean(held)}
        locked={locked}
      >
        {styles.length}
      </Line>
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setDropping(undefined);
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
    </Group>
  );
}

function Line({
  children: many,
  dressing,
  full,
  held,
  locked,
}: {
  children: number;
  dressing?: SavedStyle;
  full: boolean;
  held: boolean;
  locked: number;
}) {
  const { view } = usePage();
  if (!held) return null;
  const more =
    SUPPORT_PAGE && !view.supportedMonths ? (
      <Link
        className="text-accent underline-offset-4 hover:underline"
        href="/support"
      >
        Supporters get {STYLE_SLOTS.supporter}
      </Link>
    ) : null;
  return (
    <div className="grid gap-1 text-ui text-mute empty:hidden">
      {many ? null : (
        <p>
          Use this page’s style on your{" "}
          {view.type === "profile" ? "works" : "other works"}.
        </p>
      )}
      {dressing ? <p>New uploads start with {dressing.name}.</p> : null}
      {locked ? (
        <p>
          {locked === 1 ? "1 style is" : `${locked} styles are`} locked until
          you support Illarin again. {more}
        </p>
      ) : full ? (
        <p>
          All {many} are used. {more}
        </p>
      ) : null}
    </div>
  );
}

function Card({
  on,
  onDelete,
  one,
  onNew,
  onRename,
  onSaveOver,
  onUse,
  same,
}: {
  on: boolean;
  onDelete: () => void;
  one: SavedStyle;
  onNew: () => void;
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
        <button
          aria-label={`Use ${one.name}`}
          aria-pressed={on}
          className={cn(
            "block w-full cursor-pointer rounded-(--radius-control) ring-1 ring-ink/15 hover:ring-2 hover:ring-ink/50 disabled:pointer-events-none",
            on && "ring-2 ring-accent hover:ring-accent",
            focusRing,
          )}
          data-slot=""
          disabled={one.locked}
          onClick={onUse}
          type="button"
        >
          <span
            className={cn(
              "block transition-opacity duration-300",
              one.locked && "opacity-35 grayscale",
            )}
          >
            <Shown style={one.style} />
          </span>
        </button>
        {one.locked ? (
          <Lock
            aria-label="Locked"
            className="pointer-events-none absolute inset-0 m-auto size-4 text-ink"
          />
        ) : null}
        {one.forNew && !one.locked ? (
          <motion.span
            className="pointer-events-none absolute -top-1 -left-1 grid size-5.5 place-items-center rounded-full bg-action text-on-accent"
            layoutId="for-new-uploads"
            transition={settle}
          >
            <FileUp aria-label="For new uploads" className="size-3" />
          </motion.span>
        ) : null}
      </div>
      <div className="mt-1 flex items-center">
        {one.locked ? (
          <span className="min-w-0 flex-1 truncate px-1 text-meta text-mute">
            {one.name}
          </span>
        ) : (
          <input
            aria-label={`Name of ${one.name}`}
            className={cn(
              "h-7 w-full min-w-0 flex-1 truncate rounded-chip bg-transparent px-1 text-meta font-medium text-ink/85 hover:bg-fill focus:bg-fill",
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
                  "grid size-7 shrink-0 cursor-pointer place-items-center rounded-chip text-mute hover:bg-fill hover:text-ink",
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
                <DropdownMenuItem onClick={onNew}>
                  <FileUp aria-hidden="true" />
                  {one.forNew
                    ? "Stop using for uploads"
                    : "Use for new uploads"}
                </DropdownMenuItem>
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
        <span className="block [zoom:0.7]">
          <Mini
            flip={theme.flip}
            layout={profile ? "banner" : theme.layout}
            style={theme.style}
          />
        </span>
      </PageProvider>
    );
  const { Glimpse } = THEMES[wears];
  return (
    <PageProvider value={{ ...page, theme, wears }}>
      <Glimpse />
    </PageProvider>
  );
}
