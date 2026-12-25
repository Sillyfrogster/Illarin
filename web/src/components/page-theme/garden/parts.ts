import type { Garden, Role } from "@/lib/garden";
import type { Order } from "./bake";
import { PLANTS, SHADOW } from "./plants";
import { undergrowth } from "./scenes";
import type { Planted, Scene } from "./stage";

// garden.css steps through the same numbers of frames
const BUD_FRAMES = 14;
export const STEM_FRAMES = 18;

const nothing: Omit<Scene, "high" | "leaf" | "unit" | "wide"> = {
  breeze: false,
  density: 1,
  moves: false,
  plants: [],
};

export function portrait(
  one: Planted,
  leaf: string,
  unit: number,
): Extract<Order, { as: "scene" }> {
  const { h = 1, root = 0.5, w = 1 } = PLANTS[one.plant] ?? {};
  return {
    as: "scene",
    scene: {
      ...nothing,
      high: Math.ceil((h + SHADOW * 2) * unit),
      leaf,
      plants: [
        { ...one, size: 1, x: (root * w + SHADOW) * unit, y: SHADOW * unit },
      ],
      unit,
      wide: Math.ceil((w + SHADOW * 2) * unit),
    },
  };
}

const stem =
  (role: "stem1" | "stem2" | "stem3") =>
  ({ dyes: { leaf }, roles }: Garden): Order => ({
    ...roles[role],
    as: "strip",
    frames: STEM_FRAMES,
    leaf,
    unit: 90,
  });

const vine =
  (lies: boolean) =>
  ({ dyes: { leaf }, roles }: Garden, density: number): Order => ({
    ...roles.vine,
    as: "tile",
    leaf,
    lies,
    unit: 48 * density,
  });

export const PARTS = {
  bud: ({ dyes: { leaf }, roles }: Garden, density: number): Order => ({
    ...roles.bud,
    as: "strip",
    frames: BUD_FRAMES,
    leaf,
    unit: 46 * density,
  }),
  stem1: stem("stem1"),
  stem2: stem("stem2"),
  stem3: stem("stem3"),
  vine: vine(false),
  trail: vine(true),
  floor: ({ dyes: { leaf }, roles }: Garden): Order => ({
    as: "scene",
    scene: {
      ...nothing,
      floor: { ...undergrowth(roles), x: 0, y: 0 },
      high: 175,
      leaf,
      unit: 100,
      wide: 1100,
    },
  }),
  plate: ({ dyes: { leaf }, flower, roles }: Garden): Order =>
    portrait({ dye: roles.a1.dye, plant: plateOf(flower) }, leaf, 170),
};
export type Part = keyof typeof PARTS;

export function sizeOf(
  name: Part,
  { roles }: Garden,
): { h: number; w: number } {
  const plant = name in roles ? roles[name as Role].plant : "";
  return PLANTS[plant] ?? { h: 1, w: 1 };
}

export const plateOf = (flower: Garden["flower"]) =>
  PLANTS[`${flower}-p`] ? `${flower}-p` : `${flower}-1`;

export function headOf(flower: Garden["flower"], at = 0): string {
  const other = `${flower}-h2`;
  return at % 2 && PLANTS[other] ? other : `${flower}-h1`;
}
