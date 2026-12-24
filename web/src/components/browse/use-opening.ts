import { useEffect, useRef, useState } from "react";
import { returnCover } from "@/lib/cover-return";
import { holdScroll, workCoverTransition } from "@/lib/view-transitions";

export function useOpening(id: string) {
  const [opening, setOpening] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => returnCover(id, box.current), [id]);
  return {
    box,
    open: () => {
      holdScroll();
      setOpening(true);
    },
    opening,
    travels: opening ? workCoverTransition(id) : ({ default: "none" } as const),
  };
}
