import { useEffect, useRef, useState } from "react";

// the kinds of file held over the window, as the browser names them
export type Over = string[] | null;

const holdsFile = (event: DragEvent) =>
  event.dataTransfer?.types.includes("Files") ?? false;

// says what is held over the window, and hands over whatever is dropped anywhere on it
export function useDroppedFiles(
  enabled: boolean,
  onDrop: (files: File[], drop: DragEvent) => void,
): Over {
  const [over, setOver] = useState<Over>(null);
  const take = useRef(onDrop);
  take.current = onDrop;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let depth = 0;
    window.addEventListener(
      "dragenter",
      (event) => {
        if (!holdsFile(event)) return;
        depth += 1;
        if (depth > 1) return;
        setOver([...(event.dataTransfer?.items ?? [])].map(({ type }) => type));
      },
      { signal },
    );
    window.addEventListener(
      "dragleave",
      (event) => {
        if (!holdsFile(event)) return;
        depth = Math.max(0, depth - 1);
        if (!depth) setOver(null);
      },
      { signal },
    );
    window.addEventListener(
      "dragover",
      (event) => {
        if (holdsFile(event)) event.preventDefault();
      },
      { signal },
    );
    window.addEventListener(
      "drop",
      (event) => {
        if (!holdsFile(event)) return;
        const taken = event.defaultPrevented;
        event.preventDefault();
        depth = 0;
        setOver(null);
        const files = [...(event.dataTransfer?.files ?? [])];
        if (files.length && !taken) take.current(files, event);
      },
      { signal },
    );
    return () => {
      controller.abort();
      setOver(null);
    };
  }, [enabled]);

  return over;
}
