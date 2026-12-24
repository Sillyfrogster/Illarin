import type {
  AppFormat,
  AppName,
  DownloadFormat,
  QueuedSend,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import type { SignedInAccount } from "@/lib/auth";

const platformList = new Intl.ListFormat("en-US", { type: "disjunction" });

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

export type MainAction =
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
  const app = chosen ?? (forApp ? null : receiving[0]);
  if (app) return { kind: "send", app };
  const format = forApp
    ? downloads.find((one) => one.format === forApp.format)
    : downloads[0];
  return format
    ? { kind: "download", format, label: forApp?.label ?? null }
    : null;
}

/** installsInApp says whether an app installs this type rather than reading it as content. */
export function installsInApp(type: string): boolean {
  return type === "extension";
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

export function sendActionLabel(
  app: WorkConnectedApp,
  called: string,
  published?: string,
): string {
  if (isWaiting(app.send)) return `Sending to ${called}`;
  if (app.updateAvailable) return "Send update";
  return hasLatest(app, published) ? "Send again" : `Send to ${called}`;
}

// without a library report, the last delivery decides
export function hasLatest(app: WorkConnectedApp, published?: string): boolean {
  if (app.updateAvailable) return false;
  if (app.installedVersion !== null) return true;
  const arrived = app.send?.state === "delivered" && app.send.settledAt;
  return Boolean(
    arrived && (!published || Date.parse(arrived) >= Date.parse(published)),
  );
}

export function sendFailureLine(
  reason: string | null | undefined,
  name: string,
  called: string,
): string {
  if (reason === "withdrawn") return `${name} was removed before it arrived.`;
  if (reason === "unsupported") return `${called} can't open ${name}.`;
  return `${name} didn't reach ${called}.`;
}

export type SendSetupState =
  | { kind: "loading" }
  | { kind: "sign-in"; platform: string | null }
  | { kind: "verify-email"; platform: string | null }
  | {
      kind: "enable-receive";
      apps: WorkConnectedApp[];
      platform: string | null;
    }
  | {
      kind: "link-app";
      platform: string | null;
      incompatible: WorkConnectedApp[];
    };

/** sendSetupState returns the next setup step for a send-only card. */
export function sendSetupState({
  account,
  allowedApps,
  connectedApps,
}: {
  account: SignedInAccount | null | undefined;
  allowedApps: AppName[];
  connectedApps: WorkConnectedApp[];
}): SendSetupState {
  const platform =
    allowedApps.length > 0
      ? platformList.format(allowedApps.map((app) => app.label))
      : null;
  if (account === undefined) return { kind: "loading" };
  if (!account) return { kind: "sign-in", platform };
  if (!account.emailVerified) return { kind: "verify-email", platform };
  const needsPermission = connectedApps.filter(
    (app) =>
      !app.receivePermission && app.formatSupported && app.installSupported,
  );
  if (needsPermission.length > 0) {
    return { kind: "enable-receive", apps: needsPermission, platform };
  }
  return { kind: "link-app", platform, incompatible: connectedApps };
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
