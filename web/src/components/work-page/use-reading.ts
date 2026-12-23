import { useEffect, useState } from "react";

// the last of these parts whose top has risen past a line in the window, or nothing above the first
export function useReading(ids: string, line: number): string {
  const [here, setHere] = useState("");
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let last = "";
      for (const id of ids.split(" ")) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top < innerHeight * line) last = id;
      }
      setHere(last);
    };
    const wait = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    addEventListener("scroll", wait, { passive: true });
    addEventListener("resize", wait);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wait);
      removeEventListener("resize", wait);
    };
  }, [ids, line]);
  return here;
}
