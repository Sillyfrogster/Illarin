"use client";

import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pipette,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  type ComponentProps,
  type MouseEvent,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { PanelPublish, PanelTrouble } from "@/components/owner/PanelPublish";
import { THEMES } from "@/components/page-theme/themes";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { Button } from "@/components/ui/button";
import { PopupDress } from "@/components/ui/popup-dress";
import { Segmented } from "@/components/ui/segmented";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { Switch } from "@/components/ui/switch";
import { cn, focusRing } from "@/lib/cn";
import { LETTERINGS, type Tone } from "@/lib/dress";
import { movedTo } from "@/lib/item-list";
import {
  type Added,
  DISPLAYS,
  type Display,
  EFFECTS,
  type Effect,
  FRAMES,
  LAYOUTS,
  type Layout,
  READING,
  SHADES,
  SHAPES,
  type Style,
  swatch,
  themeStyle,
  toneOf,
  WORN,
  type Worn,
} from "@/lib/page-theme";
import { useMediaQuery } from "@/lib/use-media-query";
import { framed } from "./Art";
import {
  CHOICE,
  Dot,
  EntryFinder,
  FIELD,
  Fold,
  Folds,
  Group,
  Pick,
  Slide,
  Thumbs,
} from "./controls";
import type { From } from "./glide";
import { Mini } from "./Mini";
import { useKinds, useLabel } from "./Piece";
import { usePage } from "./page-context";
import { SavedStyles } from "./SavedStyles";
import { ShortWriter } from "./ShortWriter";
import { useSavedStyles } from "./use-saved-styles";

const TABS = [
  { value: "layout", label: "Layout" },
  { value: "style", label: "Style" },
  { value: "sections", label: "Sections" },
  { value: "saved", label: "Saved" },
] as const;
type Tab = (typeof TABS)[number]["value"] | "details";

const PANEL_STYLE = themeStyle({});

const middleOf = (one: Element): From => {
  const box = one.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};
const point = (event: MouseEvent<HTMLElement>) => middleOf(event.currentTarget);

export function Customize(props: ComponentProps<typeof Panel>) {
  return (
    <PopupDress value={PANEL_STYLE}>
      <Panel {...props} />
    </PopupDress>
  );
}

function Panel({
  canUndo,
  onDone,
  onOpen,
  onReset,
  onUndo,
}: {
  canUndo: boolean;
  onDone?: () => Promise<boolean>;
  onOpen: (open: boolean) => void;
  onReset: (from: From) => void;
  onUndo: () => void;
}) {
  const { Details, Layouts: Own, pick, picked, view, wears } = usePage();
  const [tab, setTab] = useState<Tab>(Details ? "details" : "layout");
  const themed = wears !== "none";
  const dress = themed ? "worn" : "own";
  const wide = useMediaQuery("(min-width: 64rem)");
  const first = themed ? "Flowers" : "Title";
  const [open, setOpen] = useState<{ own?: string[]; worn?: string[] }>({});
  const [saving, setSaving] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const from = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (from instanceof HTMLElement) from.focus({ preventScroll: true });
      });
    };
  }, []);
  const follow = useEffectEvent((part: string) => {
    if (part === "top") setTab(themed ? "style" : "layout");
    else if (part === "title") setTab(Details ? "details" : "style");
    else setTab("sections");
    body.current?.scrollTo(0, 0);
  });
  useLayoutEffect(() => {
    if (picked) follow(picked);
  }, [picked]);

  async function finish() {
    setSaving(true);
    const kept = onDone ? await onDone() : true;
    setSaving(false);
    if (kept) onOpen(false);
    else setTab("details");
  }

  const show = (next: Tab) => {
    setTab(next);
    pick();
    body.current?.scrollTo(0, 0);
  };
  const saved = useSavedStyles();
  const taken = <Taken onShow={() => show("style")} />;
  return (
    <aside
      aria-label="Customize page"
      className="dock outline-none fixed right-0 bottom-0 z-75 flex w-full flex-col border-l border-rule bg-plane text-ink shadow-popover max-lg:h-[56svh] max-lg:rounded-t-card max-lg:border-t lg:w-(--panel-width)"
      ref={panel}
      style={PANEL_STYLE}
      tabIndex={-1}
    >
      <div className="border-b border-rule px-5 py-3">
        <Segmented
          aria-label="Customize"
          className="w-full max-[24rem]:[&>[role=radio]]:px-0.5 max-[24rem]:[&>[role=radio]]:text-meta [&>[role=radio]]:min-w-0 [&>[role=radio]]:flex-auto [&>[role=radio]]:px-1"
          onValueChange={show}
          options={[
            ...(Details ? [{ value: "details" as const, label: "About" }] : []),
            ...TABS,
          ]}
          value={tab}
        />
      </div>
      <div
        className="grid min-h-0 flex-1 grid-cols-1 content-start gap-9 overflow-y-auto px-5 py-6 [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]"
        inert={saving}
        ref={body}
      >
        {tab === "details" && Details ? <Details /> : null}
        {tab === "layout" ? Own ? <Own /> : themed ? taken : <Layouts /> : null}
        {tab === "style" ? (
          <>
            {view.supportedMonths
              ? (Object.keys(THEMES) as (keyof typeof THEMES)[]).map((name) => (
                  <ThemeCard key={name} name={name} />
                ))
              : null}
            <Folds
              key={wears}
              onOpen={(next) => setOpen({ ...open, [dress]: next })}
              open={open[dress] ?? (wide ? [first] : [])}
            >
              {wears === "none" ? <Styles /> : <WornStyles name={wears} />}
            </Folds>
          </>
        ) : null}
        {tab === "sections" ? <Sections /> : null}
        {tab === "saved" ? <SavedStyles saved={saved} /> : null}
      </div>
      <PanelTrouble />
      <div className="flex items-center gap-1 border-t border-rule px-5 py-3">
        <Button
          aria-label="Undo"
          className="-ml-2.5"
          disabled={!canUndo}
          onClick={onUndo}
          size="icon"
          title="Undo"
          variant="ghost"
        >
          <Undo2 aria-hidden="true" />
        </Button>
        <Button onClick={(event) => onReset(point(event))} variant="ghost">
          Reset
        </Button>
        <Button
          className="mr-1 ml-auto font-semibold"
          loading={saving}
          onClick={() => void finish()}
          variant={onDone ? "primary" : "secondary"}
        >
          Done
        </Button>
        <PanelPublish />
      </div>
    </aside>
  );
}

function ThemeCard({ name }: { name: keyof typeof THEMES }) {
  const { change, pick, view, wears } = usePage();
  const card = useRef<HTMLButtonElement>(null);
  const { Glimpse } = THEMES[name];
  const on = wears === name;
  const turn = () => {
    pick();
    change(
      { worn: on ? "none" : name },
      card.current ? middleOf(card.current) : undefined,
    );
  };
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-4">
        <button
          aria-hidden="true"
          className={cn(
            "w-32 shrink-0 cursor-pointer rounded-(--radius-control) text-left ring-1 ring-ink/15 hover:ring-2 hover:ring-ink/50",
            on && "ring-2 ring-accent hover:ring-accent",
          )}
          onClick={turn}
          ref={card}
          tabIndex={-1}
          type="button"
        >
          <Glimpse />
        </button>
        <Switch
          checked={on}
          className="min-w-0 flex-1 flex-row-reverse items-center justify-between font-semibold"
          label={
            <span className="flex items-center gap-2">
              {WORN[name]}
              <SupportButterfly className="w-5" months={view.supportedMonths} />
            </span>
          }
          onCheckedChange={turn}
        />
      </div>
      {on ? <Kept name={name} /> : null}
    </div>
  );
}

function Kept({ name }: { name: Worn }) {
  return (
    <p className="text-ui text-mute">
      {WORN[name]} sets the layout, letters and background. Your own are kept,
      and come back when you turn it off or stop supporting.
    </p>
  );
}

function Taken({ onShow }: { onShow: () => void }) {
  const { wears } = usePage();
  return (
    <div className="grid justify-items-start gap-4">
      <Kept name={wears} />
      <Button onClick={onShow}>{WORN[wears]} settings</Button>
    </div>
  );
}

function WornStyles({ name }: { name: keyof typeof THEMES }) {
  const { Choices } = THEMES[name];
  return (
    <>
      {Choices ? <Choices /> : null}
      <Accent />
    </>
  );
}

function Accent() {
  const { change, theme, view } = usePage();
  const { style } = theme;
  const cover = view.tones[0] ? swatch(view.tones[0]) : VIOLET;
  return (
    <Fold
      name="Accent color"
      now={<Dot color={style.accent ? swatch(style.accent) : cover} />}
    >
      <Colors
        none="From the cover"
        noneColor={cover}
        onPick={(accent) => change({ style: { ...style, accent } })}
        picked={style.accent}
      />
    </Fold>
  );
}

function Layouts() {
  const { view } = usePage();
  return view.pictures.length ? (
    <Arranged />
  ) : (
    <p className="text-mute">Add a picture to use layouts.</p>
  );
}

function Arranged() {
  const { change, theme, view } = usePage();
  const inFrame = framed(theme);
  const sided = !["center", "banner"].includes(theme.layout);
  const fixed = inFrame && theme.shape === "original" && theme.zoom === 1;
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {(Object.keys(LAYOUTS) as Layout[]).map((layout) => (
          <Pick
            key={layout}
            label={LAYOUTS[layout]}
            on={theme.layout === layout}
            onPick={() => change({ layout }, "move")}
          >
            <Mini flip={theme.flip} layout={layout} style={theme.style} />
          </Pick>
        ))}
      </div>
      <Group name="Picture">
        {sided ? (
          <Segmented
            aria-label="Side"
            className="w-full"
            onValueChange={(side) => change({ flip: side === "left" }, "move")}
            options={[
              { value: "left", label: "Left" },
              { value: "right", label: "Right" },
            ]}
            value={theme.flip ? "left" : "right"}
          />
        ) : null}
        <Slide
          label="Size"
          onChange={(size) => change({ size })}
          value={theme.size}
        />
        <Slide
          label="Zoom"
          max={300}
          min={100}
          onChange={(zoom) => change({ zoom: zoom / 100 })}
          value={Math.round(theme.zoom * 100)}
        />
        <p className="text-ui text-mute">
          {fixed
            ? "Zoom in, then drag the picture on the page to move it."
            : "Drag the picture on the page to move it."}
        </p>
        {inFrame ? (
          <Choices
            all={SHAPES}
            onPick={(shape) => change({ shape }, "move")}
            picked={theme.shape}
          />
        ) : null}
        {view.pictures.length > 1 ? (
          <Thumbs
            onPick={(top) => change({ top }, "move")}
            picked={theme.top ?? view.pictures[0].id}
          />
        ) : null}
      </Group>
    </>
  );
}

const VIOLET = "#7c3aed";
const BOXES = { none: "None", solid: "Solid", clear: "See-through" } as const;

function Styles() {
  const { change, theme } = usePage();
  const { style } = theme;
  const set = (part: Partial<Style>) =>
    change({ style: { ...style, ...part } });
  return (
    <>
      <Fold name="Title" now={<Named {...LETTERINGS[style.font]} />}>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(LETTERINGS) as (keyof typeof LETTERINGS)[]).map(
            (one) => (
              <Letters
                family={LETTERINGS[one].family}
                key={one}
                label={LETTERINGS[one].label}
                on={style.font === one}
                onPick={() => set({ font: one })}
                weight={LETTERINGS[one].weight}
              />
            ),
          )}
        </div>
        <Slide
          label="Size"
          max={150}
          min={50}
          onChange={(titleSize) => change({ titleSize })}
          value={theme.titleSize}
        />
      </Fold>
      <Fold name="Text" now={<Named {...READING[style.reading]} />}>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(READING) as (keyof typeof READING)[]).map((one) => (
            <Letters
              family={READING[one].family}
              key={one}
              label={READING[one].label}
              on={style.reading === one}
              onPick={() => set({ reading: one })}
              weight={400}
            />
          ))}
        </div>
      </Fold>
      <Fold
        name="Accent color"
        now={<Dot color={style.accent ? swatch(style.accent) : VIOLET} />}
      >
        <Colors
          none="Violet"
          noneColor={VIOLET}
          onPick={(accent) => set({ accent })}
          picked={style.accent}
        />
      </Fold>
      <Fold
        name="Background"
        now={
          <>
            {style.tint ? <Dot color={swatch(style.tint)} /> : null}
            {SHADES[style.shade]}
          </>
        }
      >
        <Segmented
          aria-label="Brightness"
          className="w-full"
          onValueChange={(shade) => set({ shade })}
          options={(Object.keys(SHADES) as (keyof typeof SHADES)[]).map(
            (value) => ({ value, label: SHADES[value] }),
          )}
          value={style.shade}
        />
        <Colors
          none="No color"
          noneColor="#808080"
          onPick={(tint) => set({ tint })}
          picked={style.tint}
        />
        <Thumbs
          none
          onPick={(backdrop) =>
            set({ backdrop, boxes: backdrop ? "clear" : style.boxes })
          }
          picked={style.backdrop}
        />
        {style.backdrop ? (
          <>
            <Slide
              label="Fade"
              onChange={(value) => set({ dim: value / 100 })}
              value={Math.round(style.dim * 100)}
            />
            <Switch
              checked={style.tiled}
              label="Repeat as a pattern"
              onCheckedChange={(tiled) => set({ tiled })}
            />
          </>
        ) : null}
      </Fold>
      {framed(theme) ? (
        <Fold name="Picture frame" now={FRAMES[style.frame]}>
          <Choices
            all={FRAMES}
            onPick={(frame) => set({ frame })}
            picked={style.frame}
          />
        </Fold>
      ) : null}
      <Fold name="Boxes" now={BOXES[style.boxes]}>
        <Segmented
          aria-label="Boxes"
          className="w-full"
          onValueChange={(boxes) => set({ boxes })}
          options={(Object.keys(BOXES) as (keyof typeof BOXES)[]).map(
            (value) => ({ value, label: BOXES[value] }),
          )}
          value={style.boxes}
        />
        <Segmented
          aria-label="Corners"
          className="w-full"
          onValueChange={(corners) => set({ corners })}
          options={[
            { value: "round", label: "Rounded" },
            { value: "square", label: "Square" },
          ]}
          value={style.corners}
        />
      </Fold>
      <Fold name="Effect" now={EFFECTS[style.effect]}>
        <Choices
          all={EFFECTS}
          onPick={(effect: Effect) => set({ effect })}
          picked={style.effect}
        />
      </Fold>
    </>
  );
}

function Named({
  family,
  label,
  weight = 400,
}: {
  family: string;
  label: string;
  weight?: number;
}) {
  return (
    <span
      className="truncate"
      style={{ fontFamily: family, fontWeight: weight }}
    >
      {label}
    </span>
  );
}

function Choices<Key extends string>({
  all,
  onPick,
  picked,
}: {
  all: Record<Key, string>;
  onPick: (key: Key) => void;
  picked: Key;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {(Object.keys(all) as Key[]).map((one) => (
        <button
          aria-pressed={picked === one}
          className={cn(CHOICE, "h-11", focusRing)}
          key={one}
          onClick={() => onPick(one)}
          type="button"
        >
          {all[one]}
        </button>
      ))}
    </div>
  );
}

function Letters({
  family,
  label,
  on,
  onPick,
  weight,
}: {
  family: string;
  label: string;
  on: boolean;
  onPick: () => void;
  weight: number;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        CHOICE,
        "grid justify-items-center gap-2 px-2 py-3",
        focusRing,
      )}
      onClick={onPick}
      type="button"
    >
      <span
        className="text-[1.625rem] leading-none text-ink"
        style={{ fontFamily: family, fontWeight: weight }}
      >
        Aa
      </span>
      <span className="text-meta text-mute">{label}</span>
    </button>
  );
}

function Sections() {
  const {
    add,
    change,
    drop,
    LeadOptions,
    parts,
    pick,
    picked,
    sections,
    theme,
  } = usePage();
  const kinds = useKinds();
  const name = useLabel();
  if (picked && sections.includes(picked)) return <Chosen id={picked} />;
  const show = (id: string, on: boolean) =>
    change(
      {
        hidden: on
          ? theme.hidden.filter((one) => one !== id)
          : [...theme.hidden, id],
      },
      sections.includes(id) ? "move" : undefined,
    );
  return (
    <>
      <Group name="On this page">
        <Sortable
          ids={sections}
          labels={(id) => name(String(id))}
          onMove={(from, to) =>
            change({ order: movedTo(sections, from, to) }, "move")
          }
        >
          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
            {sections.map((id) => {
              const label = name(id);
              const off = theme.hidden.includes(id);
              const own = theme.added.some((one) => one.id === id);
              return (
                <SortableItem
                  className="flex items-center rounded-(--radius-control) bg-fill pr-1.5"
                  id={id}
                  key={id}
                >
                  <SortableItemHandle label={`Drag ${label}`} />
                  <button
                    className={cn(
                      "flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-(--radius-control) text-left text-ui font-medium hover:text-accent",
                      off && "text-mute",
                      focusRing,
                    )}
                    onClick={() => pick(id)}
                    type="button"
                  >
                    <span className="truncate">{label}</span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-mute"
                    />
                  </button>
                  <Button
                    aria-label={`${own ? "Remove" : off ? "Show" : "Hide"} ${label}`}
                    onClick={() => (off && !own ? show(id, true) : drop(id))}
                    size="icon-compact"
                    variant="ghost"
                  >
                    {own ? (
                      <Trash2 aria-hidden="true" />
                    ) : off ? (
                      <EyeOff aria-hidden="true" />
                    ) : (
                      <Eye aria-hidden="true" />
                    )}
                  </Button>
                </SortableItem>
              );
            })}
          </ul>
        </Sortable>
      </Group>
      {LeadOptions ? <LeadOptions /> : null}
      <Group name="Add">
        <div className="grid grid-cols-2 gap-2">
          {kinds.map(({ Icon, kind, label }) => (
            <button
              className={cn(
                CHOICE,
                "flex h-12 items-center gap-3 px-4 text-left",
                focusRing,
              )}
              key={kind}
              onClick={() => add(kind, 1)}
              type="button"
            >
              <Icon aria-hidden="true" className="size-4.5 text-mute" />
              {label}
            </button>
          ))}
        </div>
      </Group>
      {parts.all.length ? (
        <Group name={parts.title}>
          <div className="grid gap-1">
            {parts.all.map(({ id, label }) => (
              <Switch
                checked={!theme.hidden.includes(id)}
                key={id}
                label={label}
                onCheckedChange={(on) => show(id, on)}
              />
            ))}
          </div>
        </Group>
      ) : null}
    </>
  );
}

function Chosen({ id }: { id: string }) {
  const { built, change, pick, theme } = usePage();
  const label = useLabel();
  const one = theme.added.find((other) => other.id === id);
  const Options = built.find((other) => other.id === id)?.Options;
  const set = (part: Partial<Added>) =>
    change({
      added: theme.added.map((other) =>
        other.id === id ? ({ ...other, ...part } as Added) : other,
      ),
    });
  return (
    <div className="grid grid-cols-1 gap-4">
      <button
        className={cn(
          "-ml-1 flex min-w-0 cursor-pointer items-center gap-2 rounded-chip py-1 text-left text-article font-semibold text-ink hover:text-accent",
          focusRing,
        )}
        onClick={() => pick()}
        type="button"
      >
        <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
        <span className="truncate">{label(id)}</span>
        <span className="sr-only">, back to all sections</span>
      </button>
      {one ? <Edit one={one} set={set} /> : null}
      {id in DISPLAYS ? <Displays id={id as keyof Display} /> : null}
      {id === "gallery" ? <Captions /> : null}
      {Options ? <Options /> : null}
      {one?.kind === "quote" ? null : <Behind id={id} />}
    </div>
  );
}

function Captions() {
  const { change, content, source, theme, view } = usePage();
  const top = theme.top ?? view.pictures[0]?.id;
  return (
    <>
      <p className="text-ui text-mute">Captions</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {view.pictures
          .filter((one) => one.id !== top)
          .map((one, at) => (
            <li className="flex items-center gap-3" key={one.id}>
              {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
              <img
                alt=""
                className="h-11 w-16 shrink-0 rounded-(--radius-control) object-cover object-top"
                loading="lazy"
                src={source(one.thumb)}
              />
              <input
                aria-label={`Caption for picture ${at + 1}`}
                className={FIELD}
                onChange={(event) =>
                  change({
                    captions: {
                      ...theme.captions,
                      [one.id]: event.target.value,
                    },
                  })
                }
                placeholder="No caption"
                value={content.captions[one.id] ?? ""}
              />
            </li>
          ))}
      </ul>
    </>
  );
}

function Displays<Key extends keyof Display>({ id }: { id: Key }) {
  const { change, theme } = usePage();
  const all = DISPLAYS[id] as Record<string, string>;
  return (
    <Segmented
      aria-label="Display"
      className="w-full"
      onValueChange={(value) =>
        change({ display: { ...theme.display, [id]: value } as Display })
      }
      options={Object.keys(all).map((value) => ({ value, label: all[value] }))}
      value={theme.display[id] as string}
    />
  );
}

function Behind({ id }: { id: string }) {
  const { change, theme } = usePage();
  const set = (value?: string) => {
    const bands = { ...theme.bands };
    if (value) bands[id] = value;
    else delete bands[id];
    change({ bands });
  };
  return (
    <>
      <p className="text-ui text-mute">Background</p>
      <Thumbs color none onPick={set} picked={theme.bands[id]} />
    </>
  );
}

function Edit({
  one,
  set,
}: {
  one: Added;
  set: (part: Partial<Added>) => void;
}) {
  const { content, view } = usePage();
  if (one.kind === "quote")
    return (
      <>
        <textarea
          aria-label="Quote"
          className={FIELD}
          onChange={(event) => set({ line: event.target.value })}
          rows={2}
          value={one.line}
        />
        {content.lines.length ? (
          <div className="grid gap-1.5">
            {content.lines.slice(0, 5).map((line) => (
              <button
                aria-pressed={one.line === line}
                className={cn(
                  CHOICE,
                  "px-3.5 py-2.5 text-left leading-snug font-normal",
                  focusRing,
                )}
                key={line}
                onClick={() => set({ line })}
                type="button"
              >
                {line}
              </button>
            ))}
          </div>
        ) : null}
        <Thumbs
          none
          onPick={(picture) => set({ picture })}
          picked={one.picture}
        />
      </>
    );
  if (one.kind === "picture")
    return (
      <>
        <Thumbs onPick={(picture) => set({ picture })} picked={one.picture} />
        <input
          aria-label="Caption"
          className={FIELD}
          onChange={(event) => set({ caption: event.target.value })}
          placeholder="Caption"
          value={one.caption}
        />
      </>
    );
  if (one.kind === "text")
    return (
      <>
        <input
          aria-label="Title"
          className={FIELD}
          onChange={(event) => set({ title: event.target.value })}
          placeholder="Title"
          value={one.title}
        />
        <ShortWriter
          label="Text"
          onText={(text) => set({ text })}
          placeholder="Text"
          value={one.text}
        />
        <Thumbs
          none
          onPick={(picture) => set({ picture })}
          picked={one.picture}
        />
      </>
    );
  return (
    <>
      <input
        aria-label="Title"
        className={FIELD}
        onChange={(event) => set({ title: event.target.value })}
        placeholder="Title"
        value={one.title}
      />
      {one.people.map((person) => (
        <details
          className="rounded-(--radius-control) bg-fill"
          key={person.entry}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-1.5 text-ui font-medium">
            <span className="truncate">
              {content.lore.find((entry) => entry.id === person.entry)?.name}
            </span>
            <Button
              aria-label="Remove"
              onClick={() =>
                set({
                  people: one.people.filter(
                    (other) => other.entry !== person.entry,
                  ),
                })
              }
              size="icon-compact"
              variant="ghost"
            >
              <X aria-hidden="true" />
            </Button>
          </summary>
          {view.pictures.length ? (
            <div className="px-3.5 pb-3.5">
              <Thumbs
                none
                onPick={(picture) =>
                  set({
                    people: one.people.map((other) =>
                      other.entry === person.entry
                        ? { ...other, picture }
                        : other,
                    ),
                  })
                }
                picked={person.picture}
              />
            </div>
          ) : null}
        </details>
      ))}
      <EntryFinder
        onPick={(entry) => set({ people: [...one.people, { entry }] })}
        without={one.people.map((person) => person.entry)}
      />
    </>
  );
}

function Colors({
  none,
  noneColor,
  onPick,
  picked,
}: {
  none: string;
  noneColor: string;
  onPick: (tone?: Tone) => void;
  picked?: Tone;
}) {
  const { view } = usePage();
  const same = (tone: Tone) =>
    picked?.hue === tone.hue && picked?.chroma === tone.chroma;
  const custom = picked && !view.tones.some(same);
  const dot =
    "size-10 cursor-pointer rounded-full ring-offset-3 ring-offset-plane aria-pressed:ring-2 aria-pressed:ring-ink";
  return (
    <div className="flex flex-wrap gap-3">
      <button
        aria-label={none}
        aria-pressed={!picked}
        className={cn(dot, "border border-ink/20", focusRing)}
        onClick={() => onPick(undefined)}
        style={{ background: noneColor }}
        title={none}
        type="button"
      />
      {view.tones.map((tone, at) => (
        <button
          aria-label={`Color ${at + 1} from the cover`}
          aria-pressed={same(tone)}
          className={cn(dot, focusRing)}
          key={`${tone.hue}-${tone.chroma}`}
          onClick={() => onPick(tone)}
          style={{ background: swatch(tone) }}
          type="button"
        />
      ))}
      <label
        className={cn(
          "relative grid size-10 cursor-pointer place-items-center rounded-full bg-fill text-ink ring-offset-3 ring-offset-plane focus-within:ring-2 focus-within:ring-accent hover:bg-fill-hover",
          custom && "ring-2 ring-ink",
        )}
        style={custom ? { background: swatch(picked) } : undefined}
        title="Pick a color"
      >
        <Pipette aria-hidden="true" className="size-4" />
        <input
          aria-label="Pick a color"
          className="absolute inset-0 cursor-pointer opacity-0"
          onChange={(event) => onPick(toneOf(event.target.value))}
          type="color"
        />
      </label>
    </div>
  );
}
