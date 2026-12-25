import { type Dye, type Dyes, deepOf, leafOf, petalOf } from "./dyes";

export const FLOWERS = {
  rose: "Roses",
  peony: "Peonies",
  dahlia: "Dahlias",
  lily: "Lilies",
  spider: "Spider lilies",
  anemone: "Anemones",
  blossom: "Cherry blossom",
} as const;
export type Flower = keyof typeof FLOWERS;

// measured in the width of a flower's head
export type Plant = {
  w: number;
  h: number;
  tip?: [number, number];
  root: number;
  // how far it reaches left and right of its foot, from the top down
  sides?: ([number, number] | null)[];
};

export const FULL = {
  few: "A few",
  many: "Full",
  wild: "Overgrown",
} as const;
export const SIDES = { right: "Right", left: "Left" } as const;

export const COLORS = ["strong", "second", "pale", "leaf"] as const;
export type Colored = (typeof COLORS)[number];

export type Planting = {
  flower?: Flower;
  beside?: Flower;
  colors: Partial<Record<Colored, string>>;
  full: keyof typeof FULL;
  side: keyof typeof SIDES;
  whole: boolean;
  butterfly: boolean;
  breeze: boolean;
  gallery: boolean;
  ending: boolean;
};

export const PLANTING: Planting = {
  colors: {},
  full: "many",
  side: "right",
  whole: false,
  butterfly: true,
  breeze: true,
  gallery: true,
  ending: true,
};

const BESIDE: Record<Flower, Flower> = {
  rose: "anemone",
  peony: "lily",
  dahlia: "rose",
  lily: "anemone",
  spider: "lily",
  anemone: "rose",
  blossom: "peony",
};

const PALER: Flower[] = ["lily", "peony", "blossom"];

// spider lilies stand for parting to many people, so no work gets them without asking
const USUAL = (Object.keys(FLOWERS) as Flower[]).filter(
  (one) => one !== "spider",
);

export type Role =
  | "a1"
  | "a2"
  | "b1"
  | "b2"
  | "twig1"
  | "twig2"
  | "mist"
  | "grass"
  | "gum"
  | "branch1"
  | "branch2"
  | "vine"
  | "bud"
  | "stem1"
  | "stem2"
  | "stem3";

export type Garden = {
  flower: Flower;
  beside: Flower;
  dyes: Dyes;
  roles: Record<Role, { plant: string; dye: Dye }>;
};

// taken from the work's id, so it never changes
function usualFlower(id: string): Flower {
  let sum = -1;
  for (const one of id) {
    sum ^= one.charCodeAt(0);
    for (let bit = 0; bit < 8; bit += 1)
      sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0);
  }
  return USUAL[((sum ^ -1) >>> 0) % USUAL.length];
}

export function gardenOf(
  id: string,
  found: Dyes,
  { beside: given, colors, flower = usualFlower(id) }: Planting,
): Garden {
  const { leaf, pale, second, strong } = colors;
  const dyes: Dyes = {
    ...found,
    ...(strong
      ? { deep: deepOf(strong), leaf: leafOf(strong), strong: petalOf(strong) }
      : null),
    ...(second ? { second: petalOf(second) } : null),
    ...(pale ? { pale: petalOf(pale) } : null),
    ...(leaf ? { leaf } : null),
  };
  const beside = given ?? BESIDE[flower];
  const other = PALER.includes(flower) ? dyes.pale : dyes.strong;
  const green = { dye: dyes.strong };
  return {
    beside,
    dyes,
    flower,
    roles: {
      a1: { dye: dyes.strong, plant: `${flower}-1` },
      a2: { dye: other, plant: `${flower}-2` },
      b1: { dye: dyes.second, plant: `${beside}-1` },
      b2: { dye: dyes.pale, plant: `${beside}-2` },
      twig1: { dye: dyes.second, plant: "blossom-1" },
      twig2: { dye: dyes.pale, plant: "blossom-2" },
      mist: { dye: dyes.pale, plant: "mist-1" },
      grass: { ...green, plant: "grass-1" },
      gum: { ...green, plant: "gum-1" },
      branch1: { ...green, plant: "branch-1" },
      branch2: { ...green, plant: "branch-2" },
      vine: { ...green, plant: "vine-1" },
      bud: { dye: dyes.strong, plant: `${flower}-bloom` },
      stem1: { dye: dyes.strong, plant: `${flower}-stem-1` },
      stem2: { dye: other, plant: `${flower}-stem-2` },
      stem3: { dye: dyes.second, plant: `${beside}-stem-1` },
    },
  };
}
