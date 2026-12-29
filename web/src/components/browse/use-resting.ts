import {
  type FocusEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";

const REST = 220;

export function useResting(onRest?: () => void) {
  const [resting, setResting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!resting) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setResting(false);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [resting]);

  function rest() {
    onRest?.();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setResting(true), REST);
  }
  function leave() {
    clearTimeout(timer.current);
    setResting(false);
  }
  return {
    resting,
    watch: {
      onBlur: leave,
      onFocus: (event: FocusEvent) => {
        if (event.target.matches(":focus-visible")) rest();
      },
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse") rest();
      },
      onPointerLeave: leave,
    },
  };
}
