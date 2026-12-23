"use client";

import { useReducedMotion } from "framer-motion";
import { type RefObject, useEffect, useRef } from "react";
import {
  takeFlight,
  WING_SHAPE,
  wingBody,
  within,
} from "@/components/brand/flight";
import { sideMasks } from "@/components/brand/wing-mask";
import { cn } from "@/lib/cn";

const WIDE = 760;
const REST_MS = 6000;
const SHUT_MS = 340;

export type Mood = "rest" | "chase" | "carry" | "shut";

// rests on the element marked data-perch, and leaves it to follow a file held over the window
export function Butterfly({
  full,
  mood,
  onTurn,
  perch,
  picture,
  stage,
}: {
  full: number;
  mood: Mood;
  onTurn?: () => void;
  perch: string;
  picture?: string;
  stage: RefObject<HTMLElement | null>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const flight = useRef<ReturnType<typeof hover>>(null);
  const turn = useRef(onTurn);
  turn.current = onTurn;
  const still = Boolean(useReducedMotion());

  useEffect(() => {
    if (!stage.current || !layer.current) return;
    const now = hover(stage.current, layer.current, still);
    flight.current = now;
    return now.leave;
  }, [stage, still]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A new perch or motion setting means flying there again.
  useEffect(() => {
    flight.current?.settle(mood);
  }, [mood, perch, still]);

  const turns = mood === "rest" && !still;
  useEffect(() => {
    if (!turns) return;
    let opening: ReturnType<typeof setTimeout>;
    const every = setInterval(() => {
      if (document.hidden) return;
      if (!turn.current) return flight.current?.flap();
      flight.current?.settle("shut");
      opening = setTimeout(() => {
        turn.current?.();
        flight.current?.settle("rest");
      }, SHUT_MS);
    }, REST_MS);
    return () => {
      clearInterval(every);
      clearTimeout(opening);
    };
  }, [turns]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-1 overflow-x-clip opacity-0 data-ready:opacity-100"
      ref={layer}
    >
      {sideMasks.map((mask, side) => (
        <div
          className="absolute top-0 left-0 origin-top-left overflow-hidden bg-fill-hover [mask-size:100%_100%]"
          key={mask}
          style={{
            height: WIDE / WING_SHAPE,
            maskImage: mask,
            WebkitMaskImage: mask,
            width: WIDE,
          }}
        >
          <div
            className="absolute inset-0 bg-action transition-[clip-path] duration-500 ease-(--ease-wipe)"
            key={picture || "plain"}
            style={{
              clipPath: `inset(${Math.round((1 - full) * 100)}% 0 0 0)`,
            }}
          >
            {picture ? (
              // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
              <img
                alt=""
                className={cn(
                  "absolute top-0 h-full w-1/2 object-cover object-top",
                  side ? "right-0 -scale-x-100" : "left-0",
                )}
                src={picture}
              />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function hover(stage: HTMLElement, layer: HTMLElement, still: boolean) {
  const wings = [...layer.children] as HTMLElement[];
  const flight = takeFlight((at, resting) => {
    wings.forEach((wing, side) => {
      wing.style.willChange = resting ? "" : "transform";
      wing.style.transform = wingBody(at, side, WIDE).toString();
    });
  }, still);
  const { at, goal } = flight;
  const home = { x: 0, y: 0, size: 1, tall: 0 };
  let room = stage.getBoundingClientRect();
  let held: Element | null = null;
  let mood: Mood = "rest";

  const go = () => (still ? flight.land() : flight.wake());
  const grown = new ResizeObserver(() => {
    measure();
    go();
  });
  const measure = () => {
    room = stage.getBoundingClientRect();
    const now = stage.querySelector("[data-perch]");
    if (now !== held) {
      if (held) grown.unobserve(held);
      if (now) grown.observe(now);
      held = now;
    }
    const spot = now?.getBoundingClientRect();
    if (!spot) return;
    home.x = spot.left - room.left + spot.width / 2;
    home.y = spot.top - room.top + spot.height / 2;
    home.tall = spot.height;
    home.size = Math.min(spot.width, spot.height * WING_SHAPE, WIDE) / WIDE;
    Object.assign(goal, { x: home.x, y: home.y, size: home.size });
  };
  const settle = (next: Mood) => {
    mood = next;
    measure();
    goal.stir = mood === "carry" ? 1 : mood === "chase" ? 0.6 : 0;
    goal.fold = mood === "shut" ? 1 : 0;
    if (mood === "shut") goal.size *= 0.86;
    go();
  };

  const onDrag = (event: DragEvent) => {
    if (mood !== "chase") return;
    const now = stage.getBoundingClientRect();
    const half = (home.size * WIDE) / 2;
    goal.x = within(
      event.clientX - now.left,
      half * 0.7,
      now.width - half * 0.7,
    );
    goal.y = within(
      event.clientY - now.top,
      home.y - home.tall * 0.18,
      home.y + home.tall * 0.18,
    );
    go();
  };
  const onMove = (event: PointerEvent) => {
    if (mood !== "rest" || event.pointerType !== "mouse" || still) return;
    const now = stage.getBoundingClientRect();
    goal.x = home.x + (event.clientX - now.left - home.x) * 0.05;
    goal.y = home.y + (event.clientY - now.top - home.y) * 0.05;
    flight.wake();
  };
  const flap = () => {
    at.beat = 0;
    at.stir = 1;
    flight.wake();
  };

  measure();
  flight.land();
  flight.fromHeader(room, WIDE);
  layer.dataset.ready = "true";
  go();
  grown.observe(stage);
  window.addEventListener("dragover", onDrag);
  window.addEventListener("pointermove", onMove);
  return {
    flap,
    settle,
    leave: () => {
      flight.stop();
      grown.disconnect();
      window.removeEventListener("dragover", onDrag);
      window.removeEventListener("pointermove", onMove);
    },
  };
}
