import type { BrowseWork } from "./api/query";

const NAMES: Record<string, string> = {
  lumiverse: "Lumiverse",
  sillytavern: "SillyTavern",
};

export const appsNamed = (ids: string[]): string[] => [
  ...new Set(ids.flatMap((id) => NAMES[id] ?? [])),
];

export function appOnly(work: Pick<BrowseWork, "apps">): string | undefined {
  return work.apps.length === 1 ? NAMES[work.apps[0]] : undefined;
}
