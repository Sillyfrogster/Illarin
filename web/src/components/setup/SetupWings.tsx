import { useId } from "react";
import { LEFT_WING, RIGHT_WING } from "@/components/brand/Wings";
import type { SetupWork } from "@/lib/setups";

type Box = { height: number; width: number; x: number; y: number };
type Panel = { at: number; box: Box; flip?: boolean; path: string };

const [leftTop, leftLow] = LEFT_WING;
const [rightTop, rightLow] = RIGHT_WING;
const LEFT: Box = { x: 15, y: 28, width: 201, height: 263 };
const RIGHT: Box = { x: 227, y: 1, width: 209, height: 290 };
const LEFT_LOW: Box = { x: 56, y: 201, width: 119, height: 89 };
const RIGHT_LOW: Box = { x: 269, y: 201, width: 119, height: 89 };

function panels(many: number): [Panel[], Panel[]] {
  if (many < 3)
    return [
      [{ at: 0, box: LEFT, path: `${leftTop}${leftLow}` }],
      [
        {
          at: many - 1,
          box: RIGHT,
          flip: many === 1,
          path: `${rightTop}${rightLow}`,
        },
      ],
    ];
  return [
    many === 3
      ? [{ at: 0, box: LEFT, path: `${leftTop}${leftLow}` }]
      : [
          { at: 2, box: LEFT_LOW, path: leftLow },
          { at: 0, box: LEFT, path: leftTop },
        ],
    [
      { at: many - 1, box: RIGHT_LOW, path: rightLow },
      { at: 1, box: RIGHT, path: rightTop },
    ],
  ];
}

const between = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), most);

function fitted({ cover, focus }: SetupWork, box: Box) {
  const { height, width } = cover ?? box;
  const scale = Math.max(box.width / width, box.height / height);
  const wide = width * scale;
  const high = height * scale;
  const x = ((focus?.x ?? 50) / 100) * wide - box.width / 2;
  const y = ((focus?.y ?? 30) / 100) * high - box.height * 0.45;
  return {
    height: high,
    width: wide,
    x: box.x - between(x, 0, wide - box.width),
    y: box.y - between(y, 0, high - box.height),
  };
}

const middle = ({ width, x }: Box) => 2 * x + width;

function onWings(works: SetupWork[]) {
  const covered = works.filter((one) => one.cover);
  return [
    ...covered.filter((one) => !one.isNsfw),
    ...covered.filter((one) => one.isNsfw),
  ].slice(0, 4);
}

export function SetupWings({
  className,
  motion = "still",
  works,
}: {
  className?: string;
  motion?: "open" | "still";
  works: SetupWork[];
}) {
  const id = useId();
  const held = onWings(works);
  const draw = ({ at, box, flip, path }: Panel) => {
    const work = held.at(at);
    const clip = `${id}-${path.length}-${box.x}`;
    const inside = work?.cover ? (
      <>
        <clipPath id={clip}>
          <path d={path} />
        </clipPath>
        <g clipPath={`url(#${clip})`}>
          <image
            href={work.cover.url}
            preserveAspectRatio="none"
            transform={
              flip ? `translate(${middle(box)} 0) scale(-1 1)` : undefined
            }
            {...fitted(work, box)}
          />
        </g>
      </>
    ) : (
      <path
        className="wing-bare"
        d={path}
        data-empty={!works.length || undefined}
      />
    );
    return <g key={path}>{inside}</g>;
  };
  const [left, right] = panels(held.length);
  return (
    <svg
      aria-hidden="true"
      className={["wings setup-wings", className].filter(Boolean).join(" ")}
      data-motion={motion}
      viewBox="4 0 434 294"
    >
      <g className="wing" data-side="left">
        {left.map(draw)}
      </g>
      <g className="wing" data-side="right">
        {right.map(draw)}
      </g>
    </svg>
  );
}
