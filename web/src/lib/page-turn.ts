import { useSyncExternalStore } from "react";

// a page that takes less than this shows no sign of loading
const QUICK_MS = 150;
const GIVE_UP_MS = 20_000;

let turning = false;
let timers: ReturnType<typeof setTimeout>[] = [];
const watchers = new Set<() => void>();

function set(next: boolean) {
  if (turning === next) return;
  turning = next;
  for (const tell of watchers) tell();
}

export function endPageTurn() {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  set(false);
}

// a link to the same address never arrives anywhere, so nothing would end the wait
export function startPageTurn(url: string) {
  const to = new URL(url, window.location.href);
  const { origin, pathname, search } = window.location;
  if (to.origin === origin && to.pathname + to.search === pathname + search)
    return;
  endPageTurn();
  timers = [
    setTimeout(() => set(true), QUICK_MS),
    setTimeout(endPageTurn, GIVE_UP_MS),
  ];
}

export const usePageTurning = () =>
  useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
    () => turning,
    () => false,
  );
