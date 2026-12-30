import { useEffect, useEffectEvent, useRef } from "react";

export function useTapAway<Box extends HTMLElement>(
  open: boolean,
  close: () => void,
) {
  const box = useRef<Box>(null);
  const onAway = useEffectEvent((event: PointerEvent) => {
    if (!box.current?.contains(event.target as Node)) close();
  });
  useEffect(() => {
    if (!open) return;
    document.addEventListener("pointerdown", onAway);
    return () => document.removeEventListener("pointerdown", onAway);
  }, [open]);
  return box;
}
