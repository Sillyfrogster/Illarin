import type { BrowseWork } from "@/lib/api/query";
import type { Focus } from "./cover-focus";
import type { Tone } from "./dress";

export type ShownWork = BrowseWork & {
  about: string;
  focus?: Focus;
  line?: string;
  tone: Tone;
};
