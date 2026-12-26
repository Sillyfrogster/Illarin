import type { BrowseWork } from "./api/query";

export type LinkableApp = keyof typeof APPS | "other";

export const APPS = {
  lumiverse: "Lumiverse",
  sillytavern: "SillyTavern",
} as const;

export const SILLYTAVERN_EXTENSION =
  "https://github.com/Sillyfrogster/SillyTavern-Illarin";

export const EVERY_APP: LinkableApp[] = ["lumiverse", "sillytavern", "other"];

export const linkableLabel = (app: LinkableApp): string =>
  app === "other" ? "Another app" : APPS[app];

export const appsNamed = (ids: string[]): string[] => [
  ...new Set(
    ids.flatMap((id) => (id in APPS ? APPS[id as keyof typeof APPS] : [])),
  ),
];

export const appOnly = (work: Pick<BrowseWork, "apps">): string | undefined =>
  work.apps.length === 1 ? appsNamed(work.apps)[0] : undefined;

// Lumiverse 1.3.0 stops looking once deliveries are off, and only this button restarts it
export const wakeLine = (appName: string) =>
  appName === APPS.lumiverse
    ? "In Lumiverse, open Settings, then Illarin, and press Refresh permissions."
    : "";

export function linkableFor(work: {
  allowedApps: { id: string }[];
  appFormats: { fileOnly?: boolean; id: string }[];
  hasPrivatePrompts: boolean;
}): LinkableApp[] {
  const opens = work.hasPrivatePrompts
    ? work.allowedApps
    : work.appFormats.filter((one) => !one.fileOnly);
  return EVERY_APP.filter((app) => opens.some((one) => one.id === app));
}
