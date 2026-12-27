import type {
  AppFormat,
  DownloadFormat,
  QueuedSend,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import { APPS } from "@/lib/apps";

// a draft goes only to its owner's app
export function canSendWork(
  work: Pick<WorkDetail, "isOwner" | "lifecycle" | "takedown">,
): boolean {
  return !work.takedown && (work.lifecycle === "published" || work.isOwner);
}

/** isWaiting says whether a send is still on its way to the connected app. */
export function isWaiting(send: QueuedSend | null | undefined): boolean {
  return send?.state === "queued" || send?.state === "released";
}

/** readerAppFormat is the format written for the reader's own app, when the work offers one. */
export function readerAppFormat(
  apps: AppFormat[],
  readerApp: string | null,
): AppFormat | null {
  return apps.find((app) => app.id === readerApp) ?? null;
}

/** orderedFormats puts the reader's app's format first, else the recommended one. */
export function orderedFormats(
  downloads: DownloadFormat[],
  lead: string | null = null,
): DownloadFormat[] {
  const first =
    lead ?? downloads.find((offered) => offered.recommended)?.format ?? "";
  return [
    ...downloads.filter((offered) => offered.format === first),
    ...downloads.filter((offered) => offered.format !== first),
  ];
}

type MainAction =
  | { kind: "send"; app: WorkConnectedApp }
  | { kind: "download"; format: DownloadFormat; label: string | null };

export function mainAction({
  connected,
  downloads,
  forApp,
  readerApp,
}: {
  connected: WorkConnectedApp[];
  downloads: DownloadFormat[];
  forApp: AppFormat | null;
  readerApp: string | null;
}): MainAction | null {
  const receiving = connected.filter((one) => one.canReceive);
  const chosen = receiving.find(
    (one) => one.appName.toLowerCase() === readerApp,
  );
  const format = forApp
    ? downloads.find((one) => one.format === forApp.format)
    : downloads[0];
  const app = chosen ?? (forApp && format ? null : receiving[0]);
  if (app) return { kind: "send", app };
  return format
    ? { kind: "download", format, label: forApp?.label ?? null }
    : null;
}

// two linked copies of one app go by the names their owner gave them
export function appCalled(
  app: Pick<WorkConnectedApp, "appName" | "name">,
  apps: Pick<WorkConnectedApp, "appName">[],
): string {
  return apps.filter((one) => one.appName === app.appName).length > 1
    ? app.name
    : app.appName;
}

export function sendActionLabel(app: WorkConnectedApp, called: string): string {
  if (isWaiting(app.send)) return `Sending to ${called}`;
  if (app.updateAvailable) return "Send update";
  return hasLatest(app) ? "Send again" : `Send to ${called}`;
}

export function hasLatest(app: WorkConnectedApp): boolean {
  return app.installedVersion !== null && !app.updateAvailable;
}

export function sendFailureLine(
  send: QueuedSend,
  name: string,
  called: string,
): string {
  if (send.reason === "withdrawn")
    return `${name} was removed before it arrived.`;
  if (send.reason === "unsupported") return `${called} can't open ${name}.`;
  const missed = `${name} didn't reach ${called}.`;
  return send.appSaid ? `${missed} It says: “${send.appSaid}”` : missed;
}

export function leftOut(format: DownloadFormat): string {
  const missing = format.roles.filter((role) => role.verdict !== "carried");
  if (missing.length === 0) return "";
  return `Leaves out ${missing.map((role) => role.label.toLowerCase()).join(", ")}`;
}

export function unshown(format: DownloadFormat): string {
  const kept = format.roles.filter((role) => role.unshown);
  if (kept.length === 0) return "";
  return `The ${kept.map((role) => role.label.toLowerCase()).join(" and ")} inside won't show in ${Object.values(APPS).join(" or ")}`;
}

/** downloadAddress names the version where one is chosen. */
export function downloadAddress({
  workId,
  format,
  version,
}: {
  workId: string;
  format: string;
  version?: number;
}): string {
  const address = `/download/${workId}/${format}`;
  return version ? `${address}?version=${version}` : address;
}
