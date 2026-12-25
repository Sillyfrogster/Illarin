import { aspect, type Figure } from "@/lib/figure";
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
  turn?: number;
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
const SHADED = 6.55;
const CUT = 0.03;
const WIDEST = 5.7;
const ROOM = 0.24;
const SUNK = 0.3;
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

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1];

export const risen = (roles: Garden["roles"], plants: Rising[]): Spot[] =>
  plants.map(({ top, ...spot }) => ({
    ...spot,
    y: top - (PLANTS[roles[spot.plant].plant]?.h ?? 0) * (spot.size ?? 1),
  }));

const turned = (figure?: Figure): Figure | undefined =>
  figure && {
    ...figure,
    axis: 1 - figure.axis,
    left: figure.right.map((one) => 1 - one),
    right: figure.left.map((one) => 1 - one),
  };

export function bedFor(
  { roles }: Garden,
  { full, side }: Pick<Planting, "full" | "side">,
  drawn: Figure | undefined,
  cover: { height: number; width: number } | undefined,
): Bed {
  const figure = side === "left" ? turned(drawn) : drawn;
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

  if (!figure && !cover)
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

  const ratio = cover ? cover.width / cover.height : 1;
  const cropped = figure && figure.cut[0] > CUT;
  const tall = figure
    ? Math.min(cropped ? SHADED : TALL, WIDEST / aspect(figure))
    : Math.min(HANGS, SPANS / ratio);
  const half = figure ? 0 : (tall * ratio) / 2;
  const foot = FOOT + (HANGS - tall) * 0.15;
  const edge = (side: "left" | "right", height: number): number => {
    if (!figure) return half * (side === "left" ? TUCKED - 1 : 1 - TUCKED);
    const [, top, , bottom] = figure.box;
    const unit = tall / (bottom - top);
    const wide = (unit * figure.width) / figure.height;
    const rows = figure[side];
    const row = (high: number) =>
      Math.round((bottom - (high + SUNK) / unit) * rows.length);
    const near = rows.slice(
      Math.max(0, row(height + 0.35)),
      Math.max(1, row(height - 0.35)),
    );
    return ((near.length ? middle(near) : figure.axis) - figure.axis) * wide;
  };
  const few = full === "few";
  const left = LEFT.slice(few ? 1 : 0).flatMap((one) =>
    bloom({ ...one, out: -one.out }, edge("left", Math.max(one.head, 1.2))),
  );
  const right = RIGHT.filter((one) => !few || one.plant !== "a2").flatMap(
    (one) => bloom(one, edge("right", Math.max(one.head, 1.2))),
  );
  const wild = full === "wild";
  const behindLeft = (wild ? WILD_LEFT : []).flatMap((one) =>
    bloom({ ...one, out: -one.out }, edge("left", one.head)),
  );
  const behind = [
    ...(wild ? WILD : []),
    ...FAR_RIGHT.slice(0, few ? 2 : 3),
  ].flatMap((one) => bloom(one, edge("right", one.head)));
  const [sprig] = FAR_RIGHT;
  const arch = cropped
    ? [
        ...boughs(figure, tall, roles, [
          edge("right", sprig.head) + sprig.out,
          sprig.head,
        ]),
        ...bloom({ ...sprig, dim: 0.9 }, edge("right", sprig.head)),
      ]
    : [];
  const covered = figure ? covering(figure, tall) : [];
  const outer = (side: "left" | "right", ...heights: number[]) =>
    Math.max(...heights.map((high) => Math.abs(edge(side, high))));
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
  const perch = covered.find((one) => one.out < 0) ?? {
    head: LEFT[1].head,
    out: edge("left", LEFT[1].head) - LEFT[1].out,
  };
  const over = covered.flatMap((one) => bloom(one));
  const near = [...over, ...left];
  const beyond = [...near, ...behindLeft];
  const beside = (
    side: "left" | "right",
    plant: Role,
    out: number,
    top: number,
    look: Partial<Spot>,
  ): Spot => ({
    ...risen(roles, [{ ...look, plant, top, x: 0 }])[0],
    x: edge(side, 1.5) + out,
  });
  return {
    behind: [...behindLeft, ...behind],
    around: [
      beside("left", "grass", -1.1, 2.05, { dim: 0.6, late: 120 }),
      beside("left", "mist", -1.25, 0.95, { dim: 0.8, late: 140, size: 0.9 }),
      ...near,
      ...arch,
      beside("right", "gum", 0.7, 1.15, { dim: 0.7, late: 120, size: 0.8 }),
      ...right,
      beside("right", "mist", 0.5, 0.7, { dim: 0.86, late: 220, size: 0.86 }),
    ],
    reach: {
      left: Math.max(
        spread(beyond, 0.9, 4.5) + ROOM,
        outer("left", 3, 4) + ROOM,
        half + ROOM,
        2.5,
      ),
      name: Math.max(
        spread(beyond, 4.6, 6.1) + ROOM,
        outer("left", 4.6, 5.2, 5.8) + ROOM,
        foot + tall > NAMED ? half + ROOM : 0,
        2,
      ),
      right: figure
        ? Math.min(4.4, Math.max(outer("right", 2.2, 3, 4) + 1.35, 2.8))
        : half + 0.7,
    },
    tall,
    foot,
    perch: { x: perch.out - 0.12, y: perch.head + 0.3, wide: 0.78 },
    others: [RIGHT[0], RIGHT[2]].map(({ head, out }) => ({
      x: edge("right", Math.max(head, 1.2)) + out + 0.1,
      y: head + 0.32,
    })),
  };
}

const EDGE = 0.012;
const APART = 1.15;

function covering(figure: Figure, tall: number): Bloom[] {
  const [, top, , bottom] = figure.box;
  const unit = tall / (bottom - top);
  const wide = (unit * figure.width) / figure.height;
  return (["left", "right"] as const).flatMap((side) => {
    const rows = figure[side];
    const cut = rows.flatMap((at, row) =>
      (side === "left" ? at : 1 - at) < EDGE ? [(row + 0.5) / rows.length] : [],
    );
    if (cut.length < rows.length * 0.08) return [];
    const high = (share: number) => (bottom - share) * unit - SUNK;
    const from = high(cut[0]) - 0.35;
    const to = Math.max(high(cut[cut.length - 1]), 3.2);
    const line = ((side === "left" ? 0 : 1) - figure.axis) * wide;
    const kinds: Role[] =
      side === "left" ? ["a2", "b2", "a1"] : ["a1", "b1", "a2"];
    const many = Math.max(1, Math.round((from - to) / APART) + 1);
    return Array.from({ length: Math.min(3, many) }, (_, at): Bloom => {
      const head = many > 1 ? from - ((from - to) * at) / (many - 1) : from;
      return {
        plant: kinds[at % kinds.length],
        head,
        out: line + (side === "left" ? -1 : 1) * (at % 2 ? 0.2 : -0.05),
        size: 0.96,
        dim: 0.94,
        late: 260 - at * 40,
      };
    });
  });
}

const LONGEST = 4.4;

type Place = [x: number, y: number];

function boughs(
  { axis, box, ...figure }: Figure,
  tall: number,
  roles: Garden["roles"],
  [x, y]: Place,
): Spot[] {
  const wide = ((tall / (box[3] - box[1])) * figure.width) / figure.height;
  const tip = (figure.left[0] - axis) * wide - 0.45;
  const top = tall - SUNK + 0.14;
  const parts = Math.ceil((x - tip) / LONGEST);
  const reaching = (
    plant: Role,
    [fromX, fromY]: Place,
    [toX, toY]: Place,
    look: Partial<Spot>,
  ): Spot => {
    const { h, root, w } = PLANTS[roles[plant].plant] ?? {
      h: 1,
      root: 0,
      w: 1,
    };
    const turn =
      Math.atan2(toX - fromX, toY - fromY) + Math.atan2(w - root * w, h);
    return {
      ...look,
      flip: true,
      plant,
      size: Math.hypot(toX - fromX, toY - fromY) / Math.hypot(w - root * w, h),
      turn: (turn * 180) / Math.PI,
      x: fromX,
      y: fromY,
    };
  };
  const along = (part: number, up = 0): Place => [
    x + ((tip - x) * part) / parts,
    y + (top - y) * Math.min(1, (1.6 * part) / parts) + up,
  ];
  return Array.from({ length: parts }, (_, at) => parts - 1 - at).flatMap(
    (part) => [
      reaching("branch1", along(part, 0.1), along(part + 0.95, 0.22), {
        dim: 0.5,
        late: 330,
      }),
      reaching("twig1", along(part), along(part + 1), {
        late: 260 + part * 60,
      }),
    ],
  );
}
