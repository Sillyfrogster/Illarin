import type { Garden, Planting } from "@/lib/garden";
import {
  type Bed,
  END,
  LOW,
  type Rising,
  risen,
  type Spot,
  WALK,
} from "./beds";
import { PLANTS } from "./plants";
import type { Scene, Stand, Strewn } from "./stage";

// in the page's pixels, from the bottom left of the bed
export type Room = {
  wide: number;
  unit: number;
  axis: number;
  ground: number;
  low?: number;
};

export type Lay = (room: Room, garden: Garden, planting: Planting) => Scene;

const DARK = 24;

const hedge = ({ a1, a2, b1, b2, ...green }: Garden["roles"]) => ({
  across: 13,
  up: 4.4,
  seed: 5,
  rows: [
    {
      many: 9,
      of: [green.branch1, green.twig1, green.twig2, green.branch2],
      size: [1.35, 1.7],
      dim: [0.1, 0.16],
      sunk: [0, 0.12],
      haze: 0.35,
      soft: 2.8,
      turn: 14,
    },
    {
      many: 12,
      of: [a1, a2, b1, b2, green.branch1, green.branch2, green.gum],
      size: [1, 1.25],
      dim: [0.15, 0.24],
      sunk: [0.02, 0.3],
      haze: 0.22,
      soft: 2.2,
      turn: 8,
    },
    {
      many: 13,
      of: [b1, b2, green.branch1, green.branch2, green.gum, green.grass, a1],
      size: [0.8, 1],
      dim: [0.22, 0.34],
      sunk: [0.15, 0.45],
      haze: 0.1,
      soft: 1.4,
      turn: 8,
    },
  ] satisfies Strewn["rows"],
});

export const undergrowth = ({
  branch1,
  branch2,
  grass,
  gum,
  mist,
}: Garden["roles"]) => ({
  across: 11,
  up: 1.75,
  seed: 8,
  rows: [
    {
      many: 13,
      of: [branch1, gum, branch2],
      size: [0.62, 0.82],
      dim: [0.2, 0.32],
      sunk: [0.1, 0.4],
      turn: 34,
    },
    {
      many: 16,
      of: [gum, mist, branch2, branch1, grass],
      size: [0.5, 0.7],
      dim: [0.36, 0.56],
      sunk: [0.2, 0.5],
      turn: 40,
    },
    {
      many: 9,
      of: [gum, branch2, branch1],
      size: [0.42, 0.6],
      dim: [0.55, 0.8],
      sunk: [0.35, 0.6],
      turn: 50,
    },
  ] satisfies Strewn["rows"],
});

const NEXT = { a1: "b2", a2: "b1", b1: "a2", b2: "a1" } as const;

function amount(plants: Rising[], full: Planting["full"]): Rising[] {
  if (full === "many") return plants;
  if (full === "few") return plants.filter((_, at) => at % 3 !== 1);
  const behind = plants.flatMap(({ plant, top, x, ...look }) =>
    plant in NEXT
      ? {
          ...look,
          dim: 0.46,
          flip: !look.flip,
          plant: NEXT[plant as keyof typeof NEXT],
          soft: 0.8,
          top: top + 0.55,
          x: x + 0.032,
        }
      : [],
  );
  return [...behind, ...plants];
}

function stands(
  { roles }: Garden,
  spots: Spot[],
  unit: number,
  ground: number,
  soil: [number, number],
  across: (x: number) => number,
): Stand[] {
  return spots.map(({ plant, size = 1, turn = 0, x, y, ...look }) => ({
    ...look,
    ...roles[plant],
    size,
    soil: turn ? undefined : soil,
    turn: (turn * Math.PI) / 180,
    x: across(x),
    y: ground + y * unit,
  }));
}

const topOf = (plants: Stand[], unit: number) =>
  Math.max(
    ...plants.map(({ plant, size, turn = 0, y }) => {
      const { h = 0, w = 0 } = PLANTS[plant] ?? {};
      const up = h * Math.cos(turn) + w * Math.abs(Math.sin(turn));
      return y + (up * size + 0.45) * unit;
    }),
  );

// layers that share a canvas get one height, so it never has to change size
function sceneOf(
  { unit, wide }: Room,
  { dyes }: Garden,
  { breeze }: Planting,
  rest: Pick<Scene, "far" | "floor" | "plants">,
  other: Stand[] = [],
): Scene {
  const tops = [rest.far, rest.floor].map((one) =>
    one ? one.y + one.up * unit : 0,
  );
  return {
    ...rest,
    breeze,
    density: Math.min(devicePixelRatio, 2, 185 / unit),
    high: Math.ceil(Math.max(topOf([...rest.plants, ...other], unit), ...tops)),
    leaf: dyes.leaf,
    moves: true,
    unit,
    wide,
  };
}

const mirrored = (scene: Scene): Scene => ({
  ...scene,
  far: scene.far && {
    ...scene.far,
    dusk: scene.far.dusk && [
      scene.wide - scene.far.dusk[0],
      scene.wide - scene.far.dusk[1],
    ],
  },
  plants: scene.plants.map((one) => ({
    ...one,
    flip: !one.flip,
    turn: -(one.turn ?? 0),
    x: scene.wide - one.x,
  })),
});

export const layBehind =
  ({ around, behind }: Bed): Lay =>
  (room, garden, planting) => {
    const { axis, ground, low = ground, unit, wide } = room;
    const at = planting.side === "left" ? wide - axis : axis;
    const up = 4.4;
    const y = ground + 0.35 * unit;
    const [plants, other] = [behind, around].map((spots) =>
      stands(
        garden,
        spots,
        unit,
        ground,
        [ground - low + DARK, ground],
        (x) => at + x * unit,
      ),
    );
    const far = {
      ...hedge(garden.roles),
      dusk: [0, wide * 0.62] as [number, number],
      soil: [y + up * unit, y + up * 0.7 * unit] as [number, number],
      x: at + 0.4 * unit,
      y,
    };
    const scene = sceneOf(room, garden, planting, { far, plants }, other);
    return planting.side === "left" ? mirrored(scene) : scene;
  };

export const layAround =
  ({ around }: Bed): Lay =>
  (room, garden, planting) => {
    const { axis, ground, low, unit, wide } = room;
    const at = planting.side === "left" ? wide - axis : axis;
    const deep = low ?? ground;
    const y = ground - deep * 0.92;
    const scene = sceneOf(room, garden, planting, {
      floor: {
        ...undergrowth(garden.roles),
        soil: [y + 0.07 * unit, y + 1.08 * unit],
        x: at - 3 * unit,
        y,
      },
      plants: [
        ...(low
          ? stands(
              garden,
              risen(garden.roles, amount(LOW, planting.full)),
              unit,
              low,
              [DARK, low],
              (x) => x * (at - 2.6 * unit),
            )
          : []),
        ...stands(
          garden,
          around,
          unit,
          ground,
          [ground - deep + DARK, ground],
          (x) => at + x * unit,
        ),
      ],
    });
    return planting.side === "left" ? mirrored(scene) : scene;
  };

const row =
  (plants: Rising[], far: boolean): Lay =>
  (room, garden, planting) => {
    const { ground, unit, wide } = room;
    return sceneOf(room, garden, planting, {
      far: far
        ? {
            ...hedge(garden.roles),
            soil: [ground + 4.2 * unit, ground + 2.9 * unit],
            x: 0,
            y: ground - 0.2 * unit,
          }
        : undefined,
      floor: {
        ...undergrowth(garden.roles),
        soil: [DARK, ground + 0.2 * unit],
        x: wide * 0.35,
        y: ground - 0.95 * unit,
      },
      plants: stands(
        garden,
        risen(garden.roles, amount(plants, planting.full)),
        unit,
        ground,
        [DARK, ground],
        (x) => x * wide,
      ),
    });
  };

export const layWalk = row(WALK, false);
export const layEnd = row(END, true);
