"use client";

import type { KeyboardEvent, PointerEvent, SyntheticEvent } from "react";
import { useRef } from "react";
import { cn } from "@/lib/cn";

// each number is a share of the picture's own width or height
export type Frame = { height: number; width: number; x: number; y: number };

const CORNERS = [
  { name: "top left", at: "top-0 left-0 cursor-nwse-resize", x: -1, y: -1 },
  { name: "top right", at: "top-0 left-full cursor-nesw-resize", x: 1, y: -1 },
  {
    name: "bottom left",
    at: "top-full left-0 cursor-nesw-resize",
    x: -1,
    y: 1,
  },
  {
    name: "bottom right",
    at: "top-full left-full cursor-nwse-resize",
    x: 1,
    y: 1,
  },
];

const ARROWS: Record<string, [number, number]> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};

const LEAST = 0.05;
const OUTPUT_TYPES = new Set(["image/jpeg", "image/webp", "image/png"]);
const within = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), Math.max(least, most));

// how tall a frame is for its width, both as shares of this picture
const slope = (image: HTMLImageElement, aspect: number) =>
  image.naturalWidth / image.naturalHeight / aspect;

export function centeredFrame(image: HTMLImageElement, aspect: number): Frame {
  const tall = slope(image, aspect);
  const width = 0.9 * Math.min(1, 1 / tall);
  const height = width * tall;
  return { height, width, x: (1 - width) / 2, y: (1 - height) / 2 };
}

const moved = (frame: Frame, x: number, y: number): Frame => ({
  ...frame,
  x: within(frame.x + x, 0, 1 - frame.width),
  y: within(frame.y + y, 0, 1 - frame.height),
});

// grows from the corner across from the one held
function resized(frame: Frame, corner: { x: number; y: number }, by: number) {
  const tall = frame.height / frame.width;
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  const wide = corner.x > 0 ? 1 - frame.x : right;
  const high = corner.y > 0 ? 1 - frame.y : bottom;
  const width = within(frame.width + by, LEAST, Math.min(wide, high / tall));
  const height = width * tall;
  return {
    height,
    width,
    x: corner.x > 0 ? frame.x : right - width,
    y: corner.y > 0 ? frame.y : bottom - height,
  };
}

export async function cutOut(
  image: HTMLImageElement,
  frame: Frame,
  file: File,
): Promise<File> {
  const { naturalHeight, naturalWidth } = image;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(frame.width * naturalWidth);
  canvas.height = Math.round(frame.height * naturalHeight);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The picture could not be cropped.");
  context.drawImage(
    image,
    frame.x * naturalWidth,
    frame.y * naturalHeight,
    canvas.width,
    canvas.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const type = OUTPUT_TYPES.has(file.type) ? file.type : "image/png";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.92),
  );
  if (!blob) throw new Error("The picture could not be cropped.");
  const stem = file.name.replace(/\.[^.]+$/, "") || "picture";
  return new File([blob], `${stem}.${type.slice(6).replace("jpeg", "jpg")}`, {
    type,
  });
}

export function ImageCrop({
  frame,
  onFrame,
  onLoad,
  src,
}: {
  frame: Frame | null;
  onFrame: (frame: Frame) => void;
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  src: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<{ frame: Frame; x: number; y: number } | null>(null);

  const grab = (event: PointerEvent<HTMLButtonElement>) => {
    if (!frame || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { frame, x: event.clientX, y: event.clientY };
  };
  const drag =
    (change: (from: Frame, x: number, y: number) => Frame) =>
    (event: PointerEvent<HTMLButtonElement>) => {
      if (!held.current || !box.current) return;
      const { height, width } = box.current.getBoundingClientRect();
      onFrame(
        change(
          held.current.frame,
          (event.clientX - held.current.x) / width,
          (event.clientY - held.current.y) / height,
        ),
      );
    };
  const drop = () => {
    held.current = null;
  };
  const nudge =
    (change: (from: Frame, x: number, y: number) => Frame) =>
    (event: KeyboardEvent) => {
      const arrow = ARROWS[event.key];
      if (!arrow || !frame) return;
      event.preventDefault();
      const by = event.shiftKey ? 0.1 : 0.01;
      onFrame(change(frame, arrow[0] * by, arrow[1] * by));
    };
  const grips = (change: (from: Frame, x: number, y: number) => Frame) => ({
    onKeyDown: nudge(change),
    onLostPointerCapture: drop,
    onPointerDown: grab,
    onPointerMove: drag(change),
    type: "button" as const,
  });

  return (
    <div className="relative max-w-full overflow-hidden" ref={box}>
      {src ? (
        <img
          alt="Your upload, ready to crop"
          className="block max-h-[60dvh] max-w-full select-none"
          draggable={false}
          onLoad={onLoad}
          src={src}
        />
      ) : null}
      {frame ? (
        <div
          className="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] ring-1 ring-over"
          style={{
            height: `${frame.height * 100}%`,
            left: `${frame.x * 100}%`,
            top: `${frame.y * 100}%`,
            width: `${frame.width * 100}%`,
          }}
        >
          <button
            aria-label="Move the frame with the arrow keys"
            className="absolute inset-0 cursor-move touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent"
            {...grips(moved)}
          >
            <span className="pointer-events-none absolute inset-y-0 left-1/3 w-1/3 border-x border-over/40" />
            <span className="pointer-events-none absolute inset-x-0 top-1/3 h-1/3 border-y border-over/40" />
          </button>
          {CORNERS.map((corner) => (
            <button
              aria-label={`Resize from the ${corner.name} with the arrow keys`}
              className={cn(
                "group absolute grid size-9 -translate-1/2 touch-none place-items-center outline-none",
                corner.at,
              )}
              key={corner.name}
              {...grips((from, x, y) => {
                const tall = from.height / from.width;
                const across = x * corner.x;
                const down = (y * corner.y) / tall;
                const by = Math.abs(across) > Math.abs(down) ? across : down;
                return resized(from, corner, by);
              })}
            >
              <span className="size-3.5 rounded-full bg-over shadow-[0_0_0_1px_rgb(0_0_0/0.4)] group-focus-visible:ring-2 group-focus-visible:ring-accent" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
