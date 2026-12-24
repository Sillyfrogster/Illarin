import type { ManagedConnectedApp } from "@/lib/api/shapes";

const UNUSED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function isUnusedApp(
  app: Pick<ManagedConnectedApp, "connectedAt" | "lastSeenAt">,
  now = Date.now(),
): boolean {
  return now - Date.parse(app.lastSeenAt ?? app.connectedAt) > UNUSED_WINDOW_MS;
}

export function holding(app: ManagedConnectedApp): string {
  if (!app.permissions.includes("library:sync") || !app.installed) return "";
  const works = `${app.installed} ${app.installed === 1 ? "work" : "works"}`;
  return app.updatesAvailable
    ? `${works}, ${app.updatesAvailable} with an update`
    : works;
}
