"use client";

import { useReducedMotion } from "framer-motion";
import Link from "next/link";
import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import { sideMasks } from "@/components/brand/wing-mask";
import type { HomeWork } from "@/lib/home-works";

const COLUMNS = 9;
const ROWS = 4;
const SHAPE = 418 / 294;
const PULL = 20;
const DRAG = 8.4;
const TILT = 13;

const within = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), Math.max(least, most));

// the best-known works go in the middle, where the butterfly rests
function arranged(works: HomeWork[]): (HomeWork & { cell: number })[] {
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, cell) => ({
    cell,
    far: Math.hypot(
      (cell % COLUMNS) - (COLUMNS - 1) / 2,
      (Math.floor(cell / COLUMNS) - 1.2) * 1.5,
    ),
  })).sort((a, b) => a.far - b.far);
  return cells
    .map(({ cell }, at) => ({ ...works[at % works.length], cell }))
    .sort((a, b) => a.cell - b.cell);
}

export function Opening({ works }: { works: HomeWork[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const wall = useMemo(() => (works.length ? arranged(works) : []), [works]);

  useEffect(() => {
    const room = stage.current;
    if (!room || !wall.length) return;
    return fly(room, Boolean(still));
  }, [still, wall]);

  return (
    <div className="opening-stage" ref={stage}>
      <ul className="opening-wall m-0 list-none p-0">
        {wall.map((work) => (
          <li key={work.cell} style={place(work.cell)}>
            <Link className="opening-work" href={work.href} prefetch={false}>
              {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
              <img alt="" loading="lazy" src={work.cover} />
              <span className="opening-name">
                <span className="font-semibold text-on-media">{work.name}</span>
                <span className="block text-on-media/80">
                  {work.kind} by {work.creator}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="butterfly">
        {sideMasks.map((mask) => (
          <div
            className="butterfly-wing"
            key={mask}
            style={{ maskImage: mask, WebkitMaskImage: mask }}
          >
            <div className="opening-wall butterfly-light">
              {wall.map((work) => (
                // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                <img
                  alt=""
                  loading="lazy"
                  key={work.cell}
                  src={work.cover}
                  style={place(work.cell)}
                />
              ))}
            </div>
            <div className="butterfly-skin" />
          </div>
        ))}
      </div>
    </div>
  );
}

const place = (cell: number) =>
  ({
    "--column": cell % COLUMNS,
    "--row": Math.floor(cell / COLUMNS),
  }) as CSSProperties;

// moves the wings while holding the lit covers inside them exactly over the dark ones
function fly(stage: HTMLElement, still: boolean) {
  const wings = [...stage.querySelectorAll<HTMLElement>(".butterfly-wing")];
  const lights = wings.map((wing) => wing.children[0] as HTMLElement);
  const skins = wings.map((wing) => wing.children[1] as HTMLElement);
  let wide = 0;
  let room = stage.getBoundingClientRect();
  const at = { x: 0, y: 0, vx: 0, vy: 0, size: 1, grow: 0, beat: 0 };
  const goal = { x: 0, y: 0 };
  let frame = 0;
  let last = 0;

  const rest = () => {
    goal.x = room.width / 2;
    goal.y = room.height * (room.width < 700 ? 0.36 : 0.43);
  };
  const measure = () => {
    room = stage.getBoundingClientRect();
    wide = Math.min(room.width * 0.94, room.height * 1.02, 1080);
    for (const wing of wings) {
      wing.style.width = `${wide}px`;
      wing.style.height = `${wide / SHAPE}px`;
    }
    for (const light of lights) {
      light.style.width = `${room.width}px`;
      light.style.height = `${room.height}px`;
    }
    rest();
  };

  const draw = () => {
    const speed = Math.hypot(at.vx, at.vy);
    const push = Math.min(1, speed / 700);
    const open = 1 - push * 0.62 * (0.5 - 0.5 * Math.cos(at.beat));
    const lean = within(at.vx / 90, -TILT, TILT);
    const skin = String(within(1.15 - at.size * 2.6, 0, 1));
    wings.forEach((wing, side) => {
      const body = new DOMMatrix()
        .translate(at.x, at.y)
        .rotate(lean)
        .scale(at.size * open, at.size)
        .skewY((side ? -1 : 1) * (1 - open) * 16)
        .translate(-wide / 2, -wide / SHAPE / 2);
      wing.style.transform = body.toString();
      lights[side].style.transform = body.inverse().toString();
      skins[side].style.opacity = skin;
    });
  };

  const step = (now: number) => {
    const gap = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    at.vx += ((goal.x - at.x) * PULL - at.vx * DRAG) * gap;
    at.vy += ((goal.y - at.y) * PULL - at.vy * DRAG) * gap;
    at.x += at.vx * gap;
    at.y += at.vy * gap;
    at.grow += ((1 - at.size) * 16 - at.grow * 8) * gap;
    at.size += at.grow * gap;
    at.beat += gap * (9 + Math.hypot(at.vx, at.vy) / 110);
    draw();
    const moving =
      Math.hypot(at.vx, at.vy) > 1.5 ||
      Math.hypot(goal.x - at.x, goal.y - at.y) > 0.6 ||
      Math.abs(1 - at.size) > 0.002;
    frame = moving ? requestAnimationFrame(step) : 0;
  };
  const wake = () => {
    if (frame || still) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };

  const follow = (x: number, y: number) => {
    const half = wide / 2;
    goal.x = within(x, half * 0.7, room.width - half * 0.7);
    goal.y = within(y, room.height * 0.3, room.height * 0.56);
    wake();
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const now = stage.getBoundingClientRect();
    follow(event.clientX - now.left, event.clientY - now.top);
  };
  const onLeave = () => {
    rest();
    wake();
  };
  const onFocus = (event: FocusEvent) => {
    const now = stage.getBoundingClientRect();
    const { height, left, top, width } = (
      event.target as HTMLElement
    ).getBoundingClientRect();
    follow(left - now.left + width / 2, top - now.top + height / 2);
  };
  const onResize = () => {
    measure();
    at.x = goal.x;
    at.y = goal.y;
    draw();
  };

  measure();
  at.x = goal.x;
  at.y = goal.y;
  const mark = document.querySelector("header a svg")?.getBoundingClientRect();
  if (!still && mark && window.scrollY < 80) {
    at.x = mark.left + mark.height / 2 - room.left;
    at.y = mark.top + mark.height / 2 - room.top;
    at.size = Math.max(0.04, mark.height / wide);
    at.vy = 420;
  }
  draw();
  stage.dataset.ready = "true";
  wake();
  stage.addEventListener("pointermove", onMove);
  stage.addEventListener("pointerleave", onLeave);
  stage.addEventListener("focusin", onFocus);
  window.addEventListener("resize", onResize);
  return () => {
    cancelAnimationFrame(frame);
    stage.removeEventListener("pointermove", onMove);
    stage.removeEventListener("pointerleave", onLeave);
    stage.removeEventListener("focusin", onFocus);
    window.removeEventListener("resize", onResize);
  };
}
