"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Group } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { type Dyes, NO_COVER } from "@/lib/dyes";
import {
  COLORS,
  type Colored,
  FLOWERS,
  type Flower,
  FULL,
  gardenOf,
  type Planting,
  SIDES,
} from "@/lib/garden";
import { headOf, portrait } from "./parts";
import { useBaked } from "./use-baked";
import { useGarden } from "./use-garden";

const KINDS = Object.keys(FLOWERS) as Flower[];
const NAMES: Record<Colored, string> = {
  strong: "Main",
  second: "Second",
  pale: "Light",
  leaf: "Leaves",
};

const SETS: { name: string; colors: Planting["colors"] }[] = [
  {
    name: "Red and white",
    colors: { strong: "#b3142c", second: "#e8c9c4", pale: "#f6efe9" },
  },
  {
    name: "Pink and cream",
    colors: { strong: "#e0609a", second: "#f2b7a0", pale: "#fbeedd" },
  },
  {
    name: "Orange and plum",
    colors: { strong: "#e2671f", second: "#7a2a5c", pale: "#f9e2c2" },
  },
  {
    name: "Yellow and white",
    colors: { strong: "#e6ae1f", second: "#f3d98a", pale: "#fbf6e6" },
  },
  {
    name: "Blue and violet",
    colors: { strong: "#3f63c9", second: "#8b62cf", pale: "#dfe6fa" },
  },
  {
    name: "Violet and rose",
    colors: { strong: "#7d47cf", second: "#d978b4", pale: "#efe3fb" },
  },
  {
    name: "White and silver",
    colors: { strong: "#ecebf0", second: "#b9bccb", pale: "#f7f6f4" },
  },
  {
    name: "Black and red",
    colors: { strong: "#2a1420", second: "#a5182f", pale: "#cfc3c6" },
  },
];

const sets = (dyes: Dyes) => ({
  strong: dyes.strong[0],
  second: dyes.second[0],
  pale: dyes.pale[0],
  leaf: dyes.leaf,
});

export function GardenChoices() {
  const { change, theme, view } = usePage();
  const { beside, dyes, flower } = useGarden();
  const planting = theme.garden;
  const { colors } = planting;
  const set = (part: Partial<Planting>, how?: "move") =>
    change({ garden: { ...planting, ...part } }, how);
  const own = Object.keys(colors).length > 0;
  const now = { ...sets(dyes), ...colors };
  const cover = sets(
    gardenOf(view.id, view.dyes ?? NO_COVER, { ...planting, colors: {} }).dyes,
  );
  const same = (one: Planting["colors"]) =>
    COLORS.every((name) => one[name] === colors[name]);
  return (
    <>
      <Kinds beside={beside} flower={flower} onPick={(part) => set(part)} />
      <Group name="Flower colors">
        <div className="grid grid-cols-3 gap-2">
          <Palette
            colors={cover}
            name={view.pictures.length ? "From the cover" : "Violet"}
            on={!own}
            onPick={() => set({ colors: {} })}
          />
          {SETS.map((one) => (
            <Palette
              key={one.name}
              {...one}
              on={same(one.colors)}
              onPick={() => set({ colors: one.colors })}
            />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {COLORS.map((name) => (
            <Well
              color={now[name]}
              key={name}
              label={NAMES[name]}
              onPick={(color) => set({ colors: { ...colors, [name]: color } })}
            />
          ))}
        </div>
      </Group>
      <Group name="How much grows">
        <Segmented
          aria-label="How much grows"
          className="w-full"
          onValueChange={(full) => set({ full })}
          options={(Object.keys(FULL) as (keyof typeof FULL)[]).map(
            (value) => ({ label: FULL[value], value }),
          )}
          value={planting.full}
        />
        <div className="grid gap-1">
          {view.type === "extension" ? null : (
            <Switch
              checked={planting.gallery}
              label="In front of the gallery"
              onCheckedChange={(gallery) => set({ gallery })}
            />
          )}
          <Switch
            checked={planting.ending}
            label="At the end of the page"
            onCheckedChange={(ending) => set({ ending })}
          />
        </div>
      </Group>
      {view.pictures.length ? (
        <Group name="Cover">
          <Segmented
            aria-label="Side"
            className="w-full"
            onValueChange={(side) => set({ side }, "move")}
            options={(["left", "right"] as const).map((value) => ({
              label: SIDES[value],
              value,
            }))}
            value={planting.side}
          />
          {view.figure?.kind === "cut" ? (
            <Switch
              checked={planting.whole}
              label="Show the whole cover"
              onCheckedChange={(whole) => set({ whole }, "move")}
            />
          ) : null}
        </Group>
      ) : null}
      <Group name="Movement">
        <div className="grid gap-1">
          <Switch
            checked={planting.breeze}
            label="Breeze"
            onCheckedChange={(breeze) => set({ breeze })}
          />
          <Switch
            checked={planting.butterfly}
            label="Butterfly"
            onCheckedChange={(butterfly) => set({ butterfly })}
          />
        </div>
      </Group>
    </>
  );
}

const PLACES = [
  { label: "Main flower", value: "flower" },
  { label: "Beside it", value: "beside" },
] as const;
type Place = (typeof PLACES)[number]["value"];

function Kinds({
  onPick,
  ...picked
}: Record<Place, Flower> & {
  onPick: (part: Partial<Record<Place, Flower>>) => void;
}) {
  const { dyes } = useGarden();
  const [place, setPlace] = useState<Place>("flower");
  return (
    <Group name="Flowers">
      <Segmented
        aria-label="Which flower to choose"
        className="w-full"
        onValueChange={setPlace}
        options={PLACES}
        value={place}
      />
      <div className="grid grid-cols-4 gap-2">
        {KINDS.map((flower) => (
          <button
            aria-pressed={flower === picked[place]}
            className={cn(
              "grid cursor-pointer content-start justify-items-center gap-1 rounded-(--radius-control) bg-[#0a0a0a] px-1 pt-1 pb-2 text-meta leading-tight font-medium text-ink/85 ring-1 ring-ink/15 hover:ring-ink/50 aria-pressed:ring-2 aria-pressed:ring-accent",
              focusRing,
            )}
            key={flower}
            onClick={() => onPick({ [place]: flower })}
            type="button"
          >
            <Head
              dye={place === "flower" ? dyes.strong : dyes.second}
              flower={flower}
              leaf={dyes.leaf}
            />
            {FLOWERS[flower]}
          </button>
        ))}
      </div>
    </Group>
  );
}

const HEAD_PX = 110;

function Head({
  dye,
  flower,
  leaf,
}: {
  dye: Dyes["strong"];
  flower: Flower;
  leaf: string;
}) {
  const src = useBaked(portrait({ dye, plant: headOf(flower) }, leaf, HEAD_PX));
  return (
    <span className="block aspect-square w-full">
      {src ? (
        // biome-ignore lint/performance/noImgElement: The flower was drawn at the size it is shown.
        <img alt="" className="size-full scale-135 object-contain" src={src} />
      ) : null}
    </span>
  );
}

function Palette({
  colors,
  name,
  on,
  onPick,
}: {
  colors: Planting["colors"];
  name: string;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        "grid cursor-pointer content-start gap-2 rounded-(--radius-control) bg-fill p-2 text-left text-meta leading-tight font-medium text-ink/85 hover:bg-fill-hover aria-pressed:ring-2 aria-pressed:ring-accent",
        focusRing,
      )}
      onClick={onPick}
      type="button"
    >
      <span
        aria-hidden="true"
        className="flex h-6 overflow-hidden rounded-[4px]"
      >
        {(["strong", "second", "pale"] as const).map((one) => (
          <span
            className="flex-1"
            key={one}
            style={{ background: colors[one] }}
          />
        ))}
      </span>
      {name}
    </button>
  );
}

function Well({
  color,
  label,
  onPick,
}: {
  color: string;
  label: string;
  onPick: (color: string) => void;
}) {
  return (
    <label className="grid cursor-pointer justify-items-center gap-1.5 text-meta font-medium text-ink/85">
      <span
        className="relative block h-10 w-full rounded-(--radius-control) ring-1 ring-ink/20 ring-offset-2 ring-offset-plane focus-within:ring-2 focus-within:ring-accent hover:ring-ink/50"
        style={{ background: color }}
      >
        <input
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={(event) => onPick(event.target.value)}
          type="color"
          value={color}
        />
      </span>
      {label}
    </label>
  );
}
