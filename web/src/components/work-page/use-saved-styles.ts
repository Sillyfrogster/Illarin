import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { type Answer, ask } from "@/lib/api/request";
import type {
  ChangeStyleRequest,
  SavedStyle,
  SavedStyles,
  SaveStyleRequest,
} from "@/lib/api/shapes";

const PATH = "/account/styles";

export type Saved = {
  failed: boolean;
  held?: SavedStyles;
  load: () => Promise<void>;
  save: (style: SaveStyleRequest) => void;
  change: (id: string, part: ChangeStyleRequest) => void;
  remove: (id: string) => void;
};

// deleting a style can unlock another
export function useSavedStyles(): Saved {
  const [held, setHeld] = useState<SavedStyles>();
  const [failed, setFailed] = useState(false);
  const sent = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async () => {
    const { value } = await ask<SavedStyles>("GET", PATH);
    setFailed(!value);
    if (value) setHeld(value);
  }, []);
  useEffect(() => void load(), [load]);

  const show = (
    make: (styles: SavedStyle[]) => SavedStyle[],
    send: () => Promise<Answer<void>>,
    reload = false,
  ) => {
    setHeld((now) => now && { ...now, styles: make(now.styles) });
    sent.current = sent.current.then(async () => {
      const { error } = await send();
      if (error) toast.error(error);
      if (error || reload) await load();
    });
  };

  return {
    failed,
    held,
    load,
    save: (style) =>
      show(
        (styles) => [
          ...styles,
          {
            ...style,
            style: style.style as SavedStyle["style"],
            forNew: false,
            locked: false,
          },
        ],
        () => ask("POST", PATH, { body: style }),
      ),
    change: (id, part) =>
      show(
        (styles) =>
          styles.map((one) =>
            one.id === id
              ? ({ ...one, ...part } as SavedStyle)
              : part.forNew
                ? { ...one, forNew: false }
                : one,
          ),
        () => ask("PUT", `${PATH}/${id}`, { body: part }),
      ),
    remove: (id) =>
      show(
        (styles) => styles.filter((one) => one.id !== id),
        () => ask("DELETE", `${PATH}/${id}`),
        held?.styles.some((one) => one.locked),
      ),
  };
}
