import type { Plant } from "@/lib/garden";
import listed from "./plants.json";

// the room around a dyed plant for its shadow, in flower heads
export const SHADOW = 0.34;

type Sizes = { big: string; small: string };

export type Stages = Sizes & {
  at: number[];
  moves: string;
  far: number;
  hull: number[];
  from: number;
};

export type Listed = Plant & {
  hull?: number[];
  still?: Sizes;
  grow?: Stages;
  open?: Omit<Stages, "from">;
};

export const PLANTS = listed as unknown as Record<string, Listed | undefined>;
