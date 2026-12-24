export type LinkableApp = "lumiverse" | "sillytavern" | "other";

export const SILLYTAVERN_EXTENSION =
  "https://github.com/Sillyfrogster/SillyTavern-Illarin";

const LABELS: Record<LinkableApp, string> = {
  lumiverse: "Lumiverse",
  sillytavern: "SillyTavern",
  other: "Another app",
};

export const linkableLabel = (app: LinkableApp) => LABELS[app];

export const EVERY_APP: LinkableApp[] = ["lumiverse", "sillytavern", "other"];

// Lumiverse 1.3.0 stops looking once deliveries are off, and only this button restarts it
export const wakeLine = (appName: string) =>
  appName === LABELS.lumiverse
    ? "In Lumiverse, open Settings, then Illarin, and press Refresh permissions."
    : "";

export function linkableFor(work: {
  allowedApps: { id: string }[];
  appFormats: { id: string }[];
  hasPrivatePrompts: boolean;
}): LinkableApp[] {
  const opens = work.hasPrivatePrompts ? work.allowedApps : work.appFormats;
  return EVERY_APP.filter((app) => opens.some((one) => one.id === app));
}
