import { cn } from "@/lib/cn";

export const LEFT_WING = [
  "M16 29C94 28 173 57 198 115c14 33 18 73 16 119-1 42-14 58-51 56 34-16 39-37 36-75-1-29-4-48-17-54-10-5-20-3-25 1 20 13 25 35 21 65-9-29-37-43-66-51C45 157 14 114 16 29Z",
  "M174 240c-14-25-48-43-79-36-33 7-45 33-34 60 17 42 70 30 113-24Z",
];
export const RIGHT_WING = [
  "M228 234c-2-49 2-89 19-122 24-49 70-71 125-83 22-5 47-14 58-27 1 21-12 38-35 46 19 0 29-4 40-11-1 72-36 119-97 139-30 10-58 23-67 51-4-30 2-52 21-65-5-4-15-6-25-1-13 6-16 25-17 54-3 38 2 59 36 75-37 2-50-14-58-56Z",
  "M270 240c14-25 48-43 79-36 33 7 45 33 34 60-17 42-70 30-113-24Z",
];

export function Wings({
  className,
  motion = "still",
}: {
  className?: string;
  motion?: "still" | "beat" | "open" | "shut";
}) {
  return (
    <svg
      aria-hidden="true"
      className={cn("wings size-4 shrink-0 overflow-visible", className)}
      data-motion={motion}
      fill="currentColor"
      viewBox="12 0 418 294"
    >
      {[LEFT_WING, RIGHT_WING].map((side, at) => (
        <g className="wing" key={side[0]} data-side={at ? "right" : "left"}>
          {side.map((path) => (
            <path d={path} key={path} />
          ))}
        </g>
      ))}
    </svg>
  );
}
