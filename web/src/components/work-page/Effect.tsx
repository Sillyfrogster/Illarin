"use client";

import { useEffect, useRef } from "react";
import type { Effect as Kind } from "@/lib/page-theme";

type Mote = {
  x: number;
  y: number;
  size: number;
  fall: number;
  drift: number;
  turn: number;
  phase: number;
};

const COLOR: Record<Exclude<Kind, "none">, string> = {
  embers: "var(--v-accent)",
  snow: "light-dark(#8da2bd, #ffffff)",
  rain: "light-dark(rgb(70 95 130 / 0.32), rgb(200 215 235 / 0.28))",
  petals: "var(--v-accent)",
  dust: "var(--v-accent)",
};

const COUNT: Record<Exclude<Kind, "none">, number> = {
  embers: 46,
  snow: 90,
  rain: 110,
  petals: 26,
  dust: 60,
};

function draw(
  pen: CanvasRenderingContext2D,
  kind: Exclude<Kind, "none">,
  mote: Mote,
  time: number,
  color: string,
) {
  const glow = 0.5 + 0.5 * Math.sin(time * 1.6 + mote.phase);
  if (kind === "rain") {
    pen.strokeStyle = color;
    pen.lineWidth = mote.size * 0.35;
    pen.beginPath();
    pen.moveTo(mote.x, mote.y);
    pen.lineTo(mote.x - mote.drift * 0.03, mote.y - mote.fall * 0.03);
    pen.stroke();
    return;
  }
  if (kind === "petals") {
    pen.save();
    pen.translate(mote.x, mote.y);
    pen.rotate(time * mote.turn + mote.phase);
    pen.scale(
      1,
      0.45 + 0.4 * Math.abs(Math.sin(time * mote.turn + mote.phase)),
    );
    pen.fillStyle = color;
    pen.globalAlpha = 0.75;
    pen.beginPath();
    pen.moveTo(0, -mote.size * 2.4);
    pen.quadraticCurveTo(mote.size * 2.2, 0, 0, mote.size * 2.4);
    pen.quadraticCurveTo(-mote.size * 2.2, 0, 0, -mote.size * 2.4);
    pen.fill();
    pen.restore();
    return;
  }
  pen.globalAlpha =
    kind === "snow" ? 0.3 + mote.size * 0.16 : 0.15 + glow * 0.75;
  pen.fillStyle = color;
  pen.beginPath();
  pen.arc(mote.x, mote.y, mote.size * (kind === "dust" ? 0.6 : 0.8), 0, 7);
  pen.fill();
  pen.globalAlpha = 1;
}

export function Effect({ kind }: { kind: Kind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const box = canvas.current;
    const pen = box?.getContext("2d");
    if (!box || !pen || kind === "none") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const style = getComputedStyle(box);
    const size = { width: 0, height: 0 };
    const between = (low: number, high: number) =>
      low + Math.random() * (high - low);
    const speed = {
      embers: [-46, -16],
      snow: [22, 60],
      rain: [620, 900],
      petals: [28, 60],
      dust: [-8, 8],
    }[kind];
    let motes: Mote[] = [];
    const fit = () => {
      const scale = Math.min(devicePixelRatio, 2);
      size.width = box.clientWidth;
      size.height = box.clientHeight;
      box.width = size.width * scale;
      box.height = size.height * scale;
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      const many = Math.round(
        COUNT[kind] * Math.min(1, size.width / 1200 + 0.2),
      );
      motes = Array.from({ length: many }, () => ({
        x: between(0, size.width),
        y: between(0, size.height),
        size: between(1, 3.2),
        fall: between(speed[0], speed[1]),
        drift: kind === "rain" ? -120 : between(-14, 14),
        turn: between(0.4, 1.3),
        phase: between(0, 6.28),
      }));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    let frame = 0;
    let last = performance.now();
    let seen = true;
    const step = (now: number) => {
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      pen.clearRect(0, 0, size.width, size.height);
      const { color } = style;
      for (const mote of motes) {
        mote.y += mote.fall * passed;
        mote.x +=
          (mote.drift +
            (kind === "rain" ? 0 : Math.sin(now / 1400 + mote.phase) * 12)) *
          passed;
        mote.y = (mote.y + size.height + 20) % (size.height + 20);
        mote.x = (mote.x + size.width + 20) % (size.width + 20);
        draw(pen, kind, mote, now / 1000, color);
      }
      if (seen) frame = requestAnimationFrame(step);
    };
    const sight = new IntersectionObserver(([entry]) => {
      const was = seen;
      seen = entry.isIntersecting;
      if (seen && !was) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    });
    sight.observe(box);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      sight.disconnect();
    };
  }, [kind]);
  if (kind === "none") return null;
  return (
    <canvas
      className="absolute inset-0 size-full"
      ref={canvas}
      style={{ color: COLOR[kind] }}
    />
  );
}
