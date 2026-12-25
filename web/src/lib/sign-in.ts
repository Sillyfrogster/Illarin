const SIGN_IN_REASONS = {
  follow: "Sign in to follow",
  link: "Sign in to link an app",
  report: "Sign in to send a report",
  setup: "Sign in to make a setup",
  send: "Sign in to send this to your app",
  upload: "Sign in to upload",
} as const;

export type SignInReason = keyof typeof SIGN_IN_REASONS;

export function readSignInReason(asked: unknown): SignInReason | undefined {
  return Object.keys(SIGN_IN_REASONS).find((one) => one === asked) as
    | SignInReason
    | undefined;
}

export function signInTitle(reason?: SignInReason, returnTo = "") {
  const creator = /^\/(@[\w-]+)$/.exec(returnTo)?.[1];
  if (!reason) return "Sign in";
  return reason === "follow" && creator
    ? `Sign in to follow ${creator}`
    : SIGN_IN_REASONS[reason];
}

export function signInHref(returnTo: string, reason?: SignInReason) {
  const query = new URLSearchParams({ returnTo });
  if (reason) query.set("to", reason);
  return `/sign-in?${query}`;
}

const FOLLOW_KEY = "illarin.follow-after-sign-in";
const FOLLOW_FOR_MS = 30 * 60_000;

// kept in the tab and never in the address, or a link could make someone follow a stranger
export function keepFollow(handle: string) {
  try {
    window.sessionStorage.setItem(
      FOLLOW_KEY,
      JSON.stringify({ at: Date.now(), handle }),
    );
  } catch {}
}

export function takeKeptFollow(handle: string) {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(FOLLOW_KEY) ?? "{}");
    if (kept.handle !== handle) return false;
    window.sessionStorage.removeItem(FOLLOW_KEY);
    return Date.now() - kept.at < FOLLOW_FOR_MS;
  } catch {
    return false;
  }
}
