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
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { PublishBar } from "@/components/owner/PublishBar";
import { THEMES } from "@/components/page-theme/themes";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { Switch } from "@/components/ui/switch";
import { Writer } from "@/components/ui/writer/Writer";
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
import { supporter } from "@/lib/support";
import { framed } from "./Art";
import type { From } from "./glide";
import { useKinds, useLabel } from "./Piece";
import { usePage } from "./page-context";

const TABS = [
  { value: "layout", label: "Layout" },
  { value: "style", label: "Style" },
  { value: "sections", label: "Sections" },
] as const;
type Tab = (typeof TABS)[number]["value"] | "details" | "theme";

export const FIELD =
  "w-full rounded-(--radius-control) bg-fill px-3.5 py-2.5 text-ui text-ink outline-none placeholder:text-mute focus:ring-2 focus:ring-accent";
const CHOICE =
  "cursor-pointer rounded-(--radius-control) bg-fill text-ui font-medium text-ink/85 hover:bg-fill-hover hover:text-ink aria-pressed:ring-2 aria-pressed:ring-accent";

const middleOf = (one: Element): From => {
  const box = one.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};
const point = (event: MouseEvent<HTMLElement>) => middleOf(event.currentTarget);

export function Customize({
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
  const {
    Details,
    editing,
    Layouts: Own,
    pick,
    picked,
    view,
    wears,
  } = usePage();
  const [tab, setTab] = useState<Tab>(Details ? "details" : "layout");
  const themed = wears !== "none";
  const [saving, setSaving] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const follow = useEffectEvent((part: string) => {
    if (part === "top") setTab(themed ? "theme" : "layout");
    else if (part === "title") setTab(Details ? "details" : "style");
    else setTab("sections");
    body.current?.scrollTo(0, 0);
  });
  useEffect(() => {
    if (picked) follow(picked);
  }, [picked]);

  async function finish() {
    setSaving(true);
    const kept = onDone ? await onDone() : true;
    setSaving(false);
    if (kept) onOpen(false);
    else setTab("details");
  }

  if (!editing) return null;
  const show = (next: Tab) => {
    setTab(next);
    pick();
    body.current?.scrollTo(0, 0);
  };
  const taken = <Taken onShow={() => show("theme")} />;
  return (
    <aside
      aria-label="Customize page"
      className="dock fixed right-0 bottom-0 z-75 flex w-full flex-col border-l border-rule bg-plane text-ink shadow-popover max-lg:h-[56svh] max-lg:rounded-t-card max-lg:border-t lg:w-(--panel-width)"
      style={themeStyle({})}
    >
      <div className="border-b border-rule px-5 py-3">
        <Segmented
          aria-label="Customize"
          className="w-full max-[24rem]:[&>[role=radio]]:px-0.5 max-[24rem]:[&>[role=radio]]:text-meta [&>[role=radio]]:min-w-0 [&>[role=radio]]:flex-auto [&>[role=radio]]:px-1"
          onValueChange={show}
          options={[
            ...(Details ? [{ value: "details" as const, label: "About" }] : []),
            ...(view.supports
              ? [{ value: "theme" as const, label: <ThemeTab /> }]
              : []),
            ...TABS,
          ]}
          value={tab}
        />
      </div>
      <div
        className="grid min-h-0 flex-1 grid-cols-1 content-start gap-9 overflow-y-auto px-5 py-6 [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]"
        ref={body}
      >
        {tab === "details" && Details ? <Details /> : null}
        {tab === "theme" ? <Themes /> : null}
        {tab === "layout" ? Own ? <Own /> : themed ? taken : <Layouts /> : null}
        {tab === "style" ? (
          themed ? (
            <>
              <Accent />
              {taken}
            </>
          ) : (
            <Styles />
          )
        ) : null}
        {tab === "sections" ? <Sections /> : null}
      </div>
      <PublishBar />
      <div className="flex items-center gap-1 border-t border-rule px-5 py-3">
        <Button disabled={!canUndo} onClick={onUndo} variant="ghost">
          <Undo2 aria-hidden="true" /> Undo
        </Button>
        <Button onClick={(event) => onReset(point(event))} variant="ghost">
          Reset
        </Button>
        <Button
          className="ml-auto font-semibold"
          loading={saving}
          onClick={() => void finish()}
          variant={onDone ? "primary" : "secondary"}
        >
          Done
        </Button>
      </div>
    </aside>
  );
}

function Mini({
  flip,
  layout,
  style,
}: {
  flip: boolean;
  layout: Layout;
  style: Partial<Style>;
}) {
  const { picture, source, theme, view } = usePage();
  const top = picture(theme.top) ?? view.pictures[0];
  const back = picture(style.backdrop);
  const boxed = style.boxes && style.boxes !== "none";
  const font = LETTERINGS[style.font ?? "plain"];
  const across = layout === "banner";
  const image = (className: string, from = top) =>
    from ? (
      // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
      <img
        alt=""
        className={cn("absolute object-cover object-[50%_20%]", className)}
        src={source(from.thumb)}
      />
    ) : null;
  const set = {
    side: cn("top-[14%] h-[58%] w-[25%]", flip ? "left-[7%]" : "right-[7%]"),
    sidebar: cn("top-[12%] h-[52%] w-[24%]", flip ? "left-[7%]" : "right-[7%]"),
    center: "top-[9%] left-[39%] h-[44%] w-[22%]",
    banner: "inset-x-0 top-0 h-[42%] w-full",
  }[layout];
  const words = {
    side: cn("top-[20%] w-[52%]", flip ? "left-[38%]" : "left-[7%]"),
    sidebar: cn("top-[14%] w-[54%]", flip ? "left-[37%]" : "left-[7%]"),
    center: "inset-x-[14%] top-[58%] items-center text-center",
    banner: "bottom-[12%] left-[7%] w-[60%]",
  }[layout];
  return (
    <span
      aria-hidden="true"
      className="relative block aspect-[16/10] overflow-hidden rounded-(--radius-control) bg-field"
      style={themeStyle(style)}
    >
      {back ? image("inset-0 size-full opacity-45", back) : null}
      {image(
        cn(
          set,
          !across &&
            {
              none: "rounded-[3px]",
              line: "border border-ink/50 p-[2px]",
              double: "border-[3px] border-double border-accent",
              mat: "border-[3px] border-b-[9px] border-[#f6f3ec]",
              thick: "border-[3px] border-action",
            }[style.frame ?? "none"],
        ),
      )}
      {layout === "sidebar" ? (
        <span
          className={cn(
            "absolute top-[70%] h-2 w-[24%] rounded-[2px] bg-action",
            flip ? "left-[7%]" : "right-[7%]",
          )}
        />
      ) : null}
      <span
        className={cn(
          "absolute flex flex-col gap-[5px]",
          words,
          boxed && "-m-1.5 rounded-[3px] bg-plane/90 p-1.5",
        )}
      >
        <span
          className="max-w-full truncate text-[0.8125rem] leading-tight text-ink"
          style={{ fontFamily: font.family, fontWeight: font.weight }}
        >
          {view.name}
        </span>
        <span className="h-[3px] w-4/5 rounded-full bg-ink/40" />
        {layout === "sidebar" ? (
          <>
            <span className="mt-1.5 h-[3px] w-full rounded-full bg-ink/20" />
            <span className="h-[3px] w-full rounded-full bg-ink/20" />
            <span className="h-[3px] w-3/5 rounded-full bg-ink/20" />
          </>
        ) : (
          <span className="mt-0.5 h-2 w-7 rounded-[2px] bg-action" />
        )}
      </span>
    </span>
  );
}

export function Pick({
  children,
  label,
  on,
  onPick,
}: {
  children: ReactNode;
  label: string;
  on: boolean;
  onPick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        "group/pick cursor-pointer rounded-(--radius-control) text-left",
        focusRing,
      )}
      onClick={onPick}
      type="button"
    >
      <span
        className={cn(
          "block rounded-(--radius-control) ring-1 ring-ink/15 group-hover/pick:ring-2 group-hover/pick:ring-ink/50",
          on && "ring-2 ring-accent group-hover/pick:ring-accent",
        )}
      >
        {children}
      </span>
      <span className="mt-2 block text-ui font-medium text-ink/85">
        {label}
      </span>
    </button>
  );
}

function ThemeTab() {
  const { view } = usePage();
  return (
    <span className="flex items-center gap-1.5">
      <SupportButterfly
        className="w-5 max-[22rem]:hidden"
        months={supporter(view.creator)?.months}
      />
      Theme
    </span>
  );
}

function Themes() {
  const { wears } = usePage();
  const Choices = wears === "none" ? undefined : THEMES[wears].Choices;
  return (
    <>
      {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((name) => (
        <ThemeCard key={name} name={name} />
      ))}
      {Choices ? <Choices /> : null}
    </>
  );
}

function ThemeCard({ name }: { name: keyof typeof THEMES }) {
  const { change, pick, wears } = usePage();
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
      <Switch
        checked={on}
        className="-my-2 flex-row-reverse items-center justify-between py-0 font-semibold"
        label={WORN[name]}
        onCheckedChange={turn}
      />
      <button
        aria-hidden="true"
        className={cn(
          "cursor-pointer rounded-(--radius-control) text-left ring-1 ring-ink/15 hover:ring-2 hover:ring-ink/50",
          on && "ring-2 ring-accent hover:ring-accent",
        )}
        onClick={turn}
        ref={card}
        tabIndex={-1}
        type="button"
      >
        <Glimpse />
      </button>
      <Kept name={name} />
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

function Accent() {
  const { change, theme, view } = usePage();
  const { style } = theme;
  return (
    <Group name="Accent color">
      <Colors
        none="From the cover"
        noneColor={view.tones[0] ? swatch(view.tones[0]) : "#7c3aed"}
        onPick={(accent) => change({ style: { ...style, accent } })}
        picked={style.accent}
      />
    </Group>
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

function Styles() {
  const { change, theme } = usePage();
  const { style } = theme;
  const set = (part: Partial<Style>) =>
    change({ style: { ...style, ...part } });
  return (
    <>
      <Group name="Title">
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
      </Group>
      <Group name="Text">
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
      </Group>
      <Group name="Accent color">
        <Colors
          none="Violet"
          noneColor="#7c3aed"
          onPick={(accent) => set({ accent })}
          picked={style.accent}
        />
      </Group>
      <Group name="Background">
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
      </Group>
      {framed(theme) ? (
        <Group name="Picture frame">
          <Choices
            all={FRAMES}
            onPick={(frame) => set({ frame })}
            picked={style.frame}
          />
        </Group>
      ) : null}
      <Group name="Boxes">
        <Segmented
          aria-label="Boxes"
          className="w-full"
          onValueChange={(boxes) => set({ boxes })}
          options={[
            { value: "none", label: "None" },
            { value: "solid", label: "Solid" },
            { value: "clear", label: "See-through" },
          ]}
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
      </Group>
      <Group name="Effect">
        <Choices
          all={EFFECTS}
          onPick={(effect: Effect) => set({ effect })}
          picked={style.effect}
        />
      </Group>
    </>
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

export function EntryFinder({
  onPick,
  without,
}: {
  onPick: (id: string) => void;
  without: string[];
}) {
  const { lore } = usePage().content;
  const [wanted, setWanted] = useState("");
  const query = wanted.trim().toLowerCase();
  const found = query
    ? lore
        .filter(
          (entry) =>
            entry.name.toLowerCase().includes(query) &&
            !without.includes(entry.id),
        )
        .slice(0, 6)
    : [];
  return (
    <>
      <input
        aria-label="Find a lorebook entry"
        className={FIELD}
        onChange={(event) => setWanted(event.target.value)}
        placeholder="Find a lorebook entry"
        type="search"
        value={wanted}
      />
      {found.map((entry) => (
        <button
          className={cn(CHOICE, "truncate px-3.5 py-2.5 text-left", focusRing)}
          key={entry.id}
          onClick={() => {
            onPick(entry.id);
            setWanted("");
          }}
          type="button"
        >
          {entry.name}
        </button>
      ))}
    </>
  );
}

// writing in the narrow panel beside the page
export function ShortWriter(
  props: Omit<ComponentProps<typeof Writer>, "className" | "kit">,
) {
  return (
    <Writer
      {...props}
      className="rounded-(--radius-control) bg-fill p-3.5 text-ui leading-relaxed text-ink focus-within:ring-2 focus-within:ring-accent"
      kit="short"
    />
  );
}

export function Group({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) {
  return (
    <section className="grid grid-cols-1 gap-3">
      <h3 className="text-ui font-semibold text-ink">{name}</h3>
      {children}
    </section>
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

export function Thumbs({
  color = false,
  none = false,
  onPick,
  picked,
}: {
  color?: boolean;
  none?: boolean;
  onPick: (id?: string) => void;
  picked?: string;
}) {
  const { source, theme, view } = usePage();
  if (!view.pictures.length && !color) return null;
  return (
    <div className="grid max-h-60 auto-rows-max grid-cols-4 gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin]">
      {none ? (
        <button
          aria-pressed={!picked}
          className={cn(CHOICE, "aspect-square text-meta", focusRing)}
          onClick={() => onPick(undefined)}
          type="button"
        >
          None
        </button>
      ) : null}
      {color ? (
        <button
          aria-pressed={picked === "color"}
          className={cn(CHOICE, "aspect-square text-meta text-ink", focusRing)}
          onClick={() => onPick("color")}
          style={{
            background: String(themeStyle(theme.style)["--band" as "color"]),
          }}
          type="button"
        >
          Color
        </button>
      ) : null}
      {view.pictures.map((one, at) => (
        <button
          aria-label={`Picture ${at + 1}`}
          aria-pressed={picked === one.id}
          className={cn(
            CHOICE,
            "aspect-square overflow-hidden bg-media",
            focusRing,
          )}
          key={one.id}
          onClick={() => onPick(one.id)}
          type="button"
        >
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            className="size-full object-cover object-top"
            src={source(one.thumb)}
          />
        </button>
      ))}
    </div>
  );
}

export function Slide({
  label,
  max = 100,
  min = 0,
  onChange,
  value,
}: {
  label: string;
  max?: number;
  min?: number;
  onChange: (value: number) => void;
  value: number;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <label className="w-12 shrink-0 text-ui text-mute" htmlFor={id}>
        {label}
      </label>
      <input
        className="h-6 min-w-0 flex-1 cursor-pointer accent-(--v-action)"
        id={id}
        max={max}
        min={min}
        onChange={(event) => onChange(Number(event.target.value))}
        type="range"
        value={value}
      />
    </div>
  );
}
