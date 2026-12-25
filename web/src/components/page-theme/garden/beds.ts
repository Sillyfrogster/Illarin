import type { Garden, Planting, Role } from "@/lib/garden";
import { PLANTS } from "./plants";

// everything is measured in flower heads, from the foot of the bed
export type Spot = {
  plant: Role;
  x: number;
  y: number;
  size?: number;
  flip?: boolean;
  dim?: number;
  soft?: number;
  late?: number;
};

type Bloom = Omit<Spot, "x" | "y"> & { head: number; out: number };

// x runs across the page from 0 to 1, and top is how high it reaches
export type Rising = Omit<Spot, "y"> & { top: number };

type Perch = { x: number; y: number };
type Reach = { left: number; name: number; right: number };
export type Bed = {
  behind: Spot[];
  around: Spot[];
  reach: Reach;
  tall: number;
  foot: number;
  perch: Perch & { wide: number };
  others: Perch[];
};

const TALL = 7;
const ROOM = 0.24;
const HANGS = 5.5;
const SPANS = 6;
const FOOT = 0.75;
const NAMED = 4.4;
const TUCKED = 0.18;

const LEFT: Bloom[] = [
  { plant: "b2", head: 3.15, out: 0.12, size: 0.94, dim: 0.84, late: 200 },
  { plant: "a2", head: 2.2, out: 0.32, size: 0.98, late: 80 },
  { plant: "a1", head: 1.15, out: -0.6, size: 0.94, flip: true, late: 20 },
];

const RIGHT: Bloom[] = [
  { plant: "b1", head: 2.55, out: 0.2, size: 1.02, late: 140 },
  { plant: "a2", head: 1.75, out: 1.25, size: 1.02, flip: true, late: 180 },
  { plant: "b2", head: 1.05, out: -0.75, size: 0.94, late: 60 },
];

const FAR_RIGHT: Bloom[] = [
  { plant: "twig1", head: 4.9, out: 0.75, size: 1.3, dim: 0.55, late: 360 },
  { plant: "branch2", head: 3.2, out: 1.2, size: 1.25, dim: 0.34, late: 300 },
  { plant: "a1", head: 3.8, out: 0.8, size: 1, dim: 0.66, late: 240 },
];

const WILD: Bloom[] = [
  { plant: "b1", head: 4.3, out: 1.5, size: 1, dim: 0.5, late: 320 },
  { plant: "b2", head: 2.9, out: 1.75, size: 0.96, dim: 0.6, late: 280 },
];
const WILD_LEFT: Bloom[] = [
  { plant: "a1", head: 4.05, out: 0.2, size: 0.94, dim: 0.56, late: 300 },
  { plant: "b1", head: 2.75, out: 0.85, size: 0.9, dim: 0.5, late: 260 },
];

// here x runs from the page's edge at 0 to the bed at 1
export const LOW: Rising[] = [
  { plant: "branch1", x: -0.02, top: 0.95, size: 0.8, dim: 0.4, late: 340 },
  { plant: "b1", x: 0.08, top: 0.75, size: 0.76, dim: 0.62, late: 340 },
  { plant: "mist", x: 0.24, top: 0.25, size: 0.72, dim: 0.6, late: 300 },
  { plant: "a1", x: 0.35, top: 1.05, size: 0.78, flip: true, dim: 0.76 },
  { plant: "branch2", x: 0.5, top: 0.45, size: 0.7, dim: 0.5, late: 260 },
  { plant: "b2", x: 0.6, top: 0.75, size: 0.76, flip: true, dim: 0.78 },
  { plant: "grass", x: 0.72, top: 0.85, size: 0.8, flip: true, dim: 0.55 },
  { plant: "a2", x: 0.92, top: 1.45, size: 0.86, dim: 0.88, late: 180 },
];

export const WALK: Rising[] = [
  { plant: "branch2", x: 0.02, top: 2.3, size: 0.86, dim: 0.6, late: 120 },
  { plant: "a2", x: 0.045, top: 2.5, size: 0.86, late: 40 },
  { plant: "mist", x: 0.1, top: 1.4, size: 0.74, dim: 0.9, late: 160 },
  { plant: "b2", x: 0.13, top: 1.35, size: 0.78, flip: true, late: 90 },
  { plant: "grass", x: 0.5, top: 1.75, size: 0.8, dim: 0.7, late: 100 },
  { plant: "b1", x: 0.53, top: 1.45, size: 0.8, flip: true, late: 90 },
  { plant: "a1", x: 0.595, top: 1.15, size: 0.72, dim: 0.94, late: 60 },
  { plant: "gum", x: 0.88, top: 1.75, size: 0.7, dim: 0.75, late: 180 },
  { plant: "a1", x: 0.945, top: 2.7, size: 0.92, late: 60 },
  { plant: "b2", x: 0.99, top: 1.9, size: 0.86, flip: true, late: 140 },
];

export const END: Rising[] = [
  { plant: "twig2", x: 0.03, top: 3.2, size: 1, dim: 0.5, late: 260 },
  { plant: "branch1", x: 0.12, top: 2.85, size: 1.05, dim: 0.42, late: 240 },
  { plant: "a1", x: 0.02, top: 3.7, size: 0.96, dim: 0.86, late: 160 },
  { plant: "b1", x: 0.11, top: 2.8, size: 0.92, late: 80 },
  { plant: "a2", x: 0.19, top: 2.5, size: 0.92, flip: true, late: 30 },
  { plant: "mist", x: 0.27, top: 0.9, size: 0.8, dim: 0.86, late: 120 },
  { plant: "b2", x: 0.33, top: 1.85, size: 0.84, late: 70 },
  { plant: "grass", x: 0.41, top: 1.35, size: 0.84, dim: 0.6, late: 140 },
  { plant: "a1", x: 0.5, top: 1.85, size: 0.82, flip: true, dim: 0.9 },
  { plant: "gum", x: 0.57, top: 1.0, size: 0.76, dim: 0.6, late: 120 },
  { plant: "b1", x: 0.64, top: 1.95, size: 0.84, flip: true, late: 60 },
  { plant: "mist", x: 0.71, top: 0.8, size: 0.8, flip: true, dim: 0.86 },
  { plant: "a2", x: 0.78, top: 2.7, size: 0.94, late: 40 },
  { plant: "b2", x: 0.86, top: 3.0, size: 0.94, flip: true, late: 90 },
  { plant: "twig1", x: 0.95, top: 3.6, size: 1.05, dim: 0.55, late: 280 },
  {
    plant: "a1",
    x: 0.95,
    top: 3.85,
    size: 1,
    flip: true,
    dim: 0.92,
    late: 170,
  },
];

export const risen = (roles: Garden["roles"], plants: Rising[]): Spot[] =>
  plants.map(({ top, ...spot }) => ({
    ...spot,
    y: top - (PLANTS[roles[spot.plant].plant]?.h ?? 0) * (spot.size ?? 1),
  }));

export function bedFor(
  { roles }: Garden,
  full: Planting["full"],
  cover: { height: number; width: number } | undefined,
): Bed {
  const bloom = ({ head, out, ...spot }: Bloom, from = 0): Spot[] => {
    const one = PLANTS[roles[spot.plant].plant];
    if (!one?.tip) return [];
    const { h, root, tip, w } = one;
    const size = spot.size ?? 1;
    const lean = (tip[0] - root) * (spot.flip ? -1 : 1);
    return [
      {
        ...spot,
        x: from + out - lean * w * size,
        y: head - (1 - tip[1]) * h * size,
      },
    ];
  };

  if (!cover)
    return {
      behind: FAR_RIGHT.flatMap((one) => bloom(one, 1.5)),
      around: [
        ...bloom({ plant: "a1", head: 4.1, out: 0, size: 1.9 }),
        ...LEFT.slice(1).flatMap((one) =>
          bloom({ ...one, out: -one.out }, -1.5),
        ),
        ...RIGHT.flatMap((one) => bloom(one, 1.6)),
      ],
      reach: { left: 2.8, name: 2.1, right: 3.2 },
      tall: TALL,
      foot: 0,
      perch: { x: 0.12, y: 5.15, wide: 2.3 },
      others: [],
    };

  const ratio = cover.width / cover.height;
  const tall = Math.min(HANGS, SPANS / ratio);
  const half = (tall * ratio) / 2;
  const foot = FOOT + (HANGS - tall) * 0.15;
  const edge = half * (1 - TUCKED);
  const few = full === "few";
  const left = LEFT.slice(few ? 1 : 0).flatMap((one) =>
    bloom({ ...one, out: -one.out }, -edge),
  );
  const right = RIGHT.filter((one) => !few || one.plant !== "a2").flatMap(
    (one) => bloom(one, edge),
  );
  const wild = full === "wild";
  const behindLeft = (wild ? WILD_LEFT : []).flatMap((one) =>
    bloom({ ...one, out: -one.out }, -edge),
  );
  const behind = [
    ...(wild ? WILD : []),
    ...FAR_RIGHT.slice(0, few ? 2 : 3),
  ].flatMap((one) => bloom(one, edge));
  const spread = (spots: Spot[], from: number, to: number) =>
    Math.max(
      0,
      ...spots.flatMap(({ flip, plant, size = 1, x, y }) => {
        const { h = 0, sides = [] } = PLANTS[roles[plant].plant] ?? {};
        return sides.flatMap((side, row) => {
          const height = y + (1 - (row + 0.5) / sides.length) * h * size;
          return side && height > from && height < to
            ? -x + (flip ? side[1] : -side[0]) * size
            : [];
        });
      }),
    );
  const beyond = [...left, ...behindLeft];
  const beside = (
    side: "left" | "right",
    plant: Role,
    out: number,
    top: number,
    look: Partial<Spot>,
  ): Spot => ({
    ...risen(roles, [{ ...look, plant, top, x: 0 }])[0],
    x: (side === "left" ? -edge : edge) + out,
  });
  return {
    behind: [...behindLeft, ...behind],
    around: [
      beside("left", "grass", -1.1, 2.05, { dim: 0.6, late: 120 }),
      beside("left", "mist", -1.25, 0.95, { dim: 0.8, late: 140, size: 0.9 }),
      ...left,
      beside("right", "gum", 0.7, 1.15, { dim: 0.7, late: 120, size: 0.8 }),
      ...right,
      beside("right", "mist", 0.5, 0.7, { dim: 0.86, late: 220, size: 0.86 }),
    ],
    reach: {
      left: Math.max(spread(beyond, 0.9, 4.5) + ROOM, half + ROOM, 2.5),
      name: Math.max(
        spread(beyond, 4.6, 6.1) + ROOM,
        (foot + tall > NAMED ? half : edge) + ROOM,
        2,
      ),
      right: half + 0.7,
    },
    tall,
    foot,
    perch: {
      x: -edge - LEFT[1].out - 0.12,
      y: LEFT[1].head + 0.3,
      wide: 0.78,
    },
    others: [RIGHT[0], RIGHT[2]].map(({ head, out }) => ({
      x: edge + out + 0.1,
      y: head + 0.32,
    })),
  };
}
