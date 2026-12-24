import { useEffect, useRef } from "react";
import { ask } from "@/components/account/request";
import type {
  ConnectedAppList,
  ManagedConnectedApp,
} from "@/lib/api/shapes/connect";

const EVERY_MS = 2500;

// linking often finishes in the app or another tab, so this watches for a new app
export function useNewLink(
  watching: boolean,
  onLinked: (app: ManagedConnectedApp) => void,
) {
  const tell = useRef(onLinked);
  tell.current = onLinked;
  useEffect(() => {
    if (!watching) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let known: Set<string> | undefined;
    async function look() {
      clearTimeout(timer);
      if (!document.hidden || !known) {
        const answer = await ask<ConnectedAppList>("GET", "/v1/connected-apps");
        if (!live) return;
        if (!answer.trouble) {
          const now = answer.data.items.filter((app) => !app.revokedAt);
          const added = known && now.find((app) => !known?.has(app.id));
          if (added) return tell.current(added);
          known ??= new Set(now.map((app) => app.id));
        }
      }
      timer = setTimeout(look, EVERY_MS);
    }
    const back = () => {
      if (!document.hidden && known) void look();
    };
    void look();
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [watching]);
}
