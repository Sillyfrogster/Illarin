import { useReducedMotion } from "framer-motion";
import { useEffect, useState, useSyncExternalStore } from "react";

const KEY = "moving-pictures:v1";
const CHANGED = "moving-pictures";

type Frugal = Navigator & { connection?: { saveData?: boolean } };

function listen(tell: () => void) {
  addEventListener(CHANGED, tell);
  addEventListener("storage", tell);
  return () => {
    removeEventListener(CHANGED, tell);
    removeEventListener("storage", tell);
  };
}

function readPaused() {
  try {
    return localStorage.getItem(KEY) === "paused";
  } catch {
    return false;
  }
}

export function pausePictures(paused: boolean) {
  try {
    if (paused) localStorage.setItem(KEY, "paused");
    else localStorage.removeItem(KEY);
  } catch {}
  dispatchEvent(new Event(CHANGED));
}

export function usePaused() {
  return useSyncExternalStore(listen, readPaused, () => false);
}

// empty until the whole moving picture has loaded
export function useMoving(moving?: string, on = true): string | undefined {
  const [loaded, setLoaded] = useState<string>();
  const still = useReducedMotion();
  const paused = usePaused();
  const wanted = on && !still && !paused ? moving : undefined;
  useEffect(() => {
    if (!wanted || (navigator as Frugal).connection?.saveData) return;
    const picture = new Image();
    picture.onload = () => setLoaded(wanted);
    picture.src = wanted;
    return () => {
      picture.onload = null;
    };
  }, [wanted]);
  return wanted && wanted === loaded ? wanted : undefined;
}
