"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { takeFlight, wingBody } from "@/components/brand/flight";
import { still } from "@/lib/still";

const LEAN = -17;
const LEAVES_MS = 1500;
const RESTS = [5200, 900, 7600, 700, 9400, 1100];
const NEAR = 74;
const NONE: never[] = [];

export function Flier({
  comes,
  others = NONE,
  picture,
  shape,
  facing = 1,
  wide,
  x: out,
  y,
}: {
  comes: "never" | "now" | "here";
  others?: { x: number; y: number }[];
  picture: string;
  shape: number;
  facing?: 1 | -1;
  wide: number;
  x: number;
  y: number;
}) {
  const x = out * facing;
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const room = box.current;
    if (!room || comes === "never") return;
    const wings = [...room.children] as HTMLElement[];
    const size = room.offsetWidth;
    const places = [{ x: out, y }, ...others].map((one) => ({
      x: size / 2 + ((one.x * facing - x) * size) / wide,
      y: room.offsetHeight / 2 - ((one.y - y) * size) / wide,
    }));
    let sits = 0;
    const quiet = still();
    const flight = takeFlight((at) => {
      const rest = 1 - Math.min(1, Math.hypot(at.vx, at.vy) / 260);
      const lie = new DOMMatrix()
        .translate(at.x, at.y)
        .rotate(LEAN * rest)
        .scale(1, 1 - 0.14 * rest)
        .translate(-at.x, -at.y);
      wings.forEach((wing, side) => {
        wing.style.transform = lie
          .multiply(wingBody(at, side, size, shape))
          .toString();
      });
    }, quiet);
    Object.assign(flight.goal, places[0], { size: 1, fold: 0.5 });
    const flies = comes === "now" && !quiet;
    const leave = setTimeout(
      () => {
        room.style.visibility = "visible";
        if (flies) {
          flight.at.fold = 0;
          flight.fromHeader(room.getBoundingClientRect(), size);
          if (!flight.at.x && !flight.at.y) flight.land();
          flight.wake();
        } else flight.land();
      },
      flies ? LEAVES_MS : 0,
    );
    let turn = 0;
    let timer = quiet
      ? undefined
      : setTimeout(function open() {
          turn += 1;
          flight.goal.fold = turn % 2 ? 0.12 : 0.78;
          if (room.getBoundingClientRect().bottom > 0) flight.wake();
          timer = setTimeout(open, RESTS[turn % RESTS.length]);
        }, 3200 + LEAVES_MS);
    const disturb = (event: PointerEvent) => {
      const { at, goal } = flight;
      if (event.pointerType !== "mouse" || Math.hypot(at.vx, at.vy) > 8) return;
      const from = room.getBoundingClientRect();
      const far = (one: { x: number; y: number }) =>
        Math.hypot(
          event.clientX - from.left - one.x,
          event.clientY - from.top - one.y,
        );
      if (far(at) > NEAR) return;
      const [next] = places
        .map((one, index) => ({ away: far(one), index }))
        .filter((one) => one.index !== sits && one.away > NEAR * 2)
        .sort(() => Math.random() - 0.5);
      if (!next) return;
      sits = next.index;
      Object.assign(goal, places[sits], { fold: 0.3 });
      at.vy -= 260;
      flight.wake();
    };
    const garden = quiet ? null : room.closest<HTMLElement>(".garden-open");
    garden?.addEventListener("pointermove", disturb, { passive: true });
    return () => {
      garden?.removeEventListener("pointermove", disturb);
      clearTimeout(leave);
      clearTimeout(timer);
      flight.stop();
    };
  }, [comes, facing, others, out, shape, wide, x, y]);
  return (
    <span
      aria-hidden="true"
      className="flier"
      ref={box}
      style={
        {
          "--x": x,
          "--y": y,
          "--wide": wide,
          "--picture": `url("${picture}")`,
          aspectRatio: shape,
        } as CSSProperties
      }
    >
      <span />
      <span />
    </span>
  );
}
