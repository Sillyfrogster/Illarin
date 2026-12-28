import { useCallback, useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { still } from "@/lib/still";
import { butterflyPicture } from "@/lib/support";
import { takeFlight, WING_SHAPE, wingBody } from "./flight";
import { sideMasks } from "./wing-mask";

const AWAY = 148;
const RISE = 110;
const PAUSE_MS = 480;
const OWN_SHAPE = 712 / 619;

type Spot = Pick<DOMRect, "height" | "left" | "top" | "width">;

const middle = ({ height, left, top, width }: Spot) => ({
  x: left + width / 2,
  y: top + height / 2,
});

export const shownCover = () =>
  [...document.querySelectorAll<HTMLElement>("[data-card-art]")].find((art) => {
    const { bottom, top } = art.getBoundingClientRect();
    return (
      bottom > 0 &&
      top < innerHeight &&
      art.checkVisibility({ visibilityProperty: true })
    );
  });

export const coverPicture = () =>
  document.querySelector<HTMLImageElement>("[data-card-art] img")?.currentSrc;

function drawOwn(wide: number, months: number) {
  const layer = document.createElement("div");
  layer.ariaHidden = "true";
  layer.className =
    "pointer-events-none fixed inset-0 z-100 overflow-clip [filter:drop-shadow(0_0_14px_rgb(0_0_0/0.6))]";
  for (const half of ["0 50% 0 0", "0 0 0 50%"]) {
    const wing = document.createElement("div");
    wing.className = "absolute top-0 left-0 origin-top-left";
    Object.assign(wing.style, {
      background: `url("${butterflyPicture(months)}") 0 0 / 100% 100%`,
      clipPath: `inset(${half})`,
      height: `${wide / OWN_SHAPE}px`,
      width: `${wide}px`,
    });
    layer.append(wing);
  }
  return layer;
}

function drawWings(wide: number, picture?: string) {
  const layer = document.createElement("div");
  layer.ariaHidden = "true";
  layer.className =
    "pointer-events-none fixed inset-0 z-100 overflow-clip [filter:drop-shadow(0_0_1px_var(--v-accent))_drop-shadow(0_0_14px_rgb(0_0_0/0.6))]";
  for (const mask of sideMasks) {
    const wing = document.createElement("div");
    wing.className =
      "absolute top-0 left-0 origin-top-left overflow-hidden bg-action [mask-size:100%_100%]";
    Object.assign(wing.style, {
      height: `${wide / WING_SHAPE}px`,
      maskImage: mask,
      width: `${wide}px`,
    });
    if (picture) {
      const face = document.createElement("img");
      face.alt = "";
      face.className = `absolute top-0 h-full w-1/2 object-cover object-top ${
        layer.childElementCount ? "right-0 -scale-x-100" : "left-0"
      }`;
      face.src = picture;
      wing.append(face);
    }
    layer.append(wing);
  }
  return layer;
}

// the butterfly fades out short of the cover it lands on, so the same picture is never seen twice
function carry({
  from,
  months,
  onLand,
  picture,
  to,
}: {
  from: Spot;
  months?: number;
  onLand?: () => void;
  picture?: string;
  to?: Spot;
}) {
  if (still()) return;
  const wide = Math.max(AWAY, from.width, to?.width ?? 0);
  const layer = months ? drawOwn(wide, months) : drawWings(wide, picture);
  const shape = months ? OWN_SHAPE : WING_SHAPE;
  const wings = [...layer.children] as HTMLElement[];
  let leaving = false;
  const flight = takeFlight((at) => {
    wings.forEach((wing, side) => {
      wing.style.transform = wingBody(at, side, wide, shape).toString();
    });
    const { goal } = flight ?? {};
    if (!goal || !layer.isConnected) return;
    if (!to) {
      if (at.y < -AWAY / 2) end();
    } else if (
      !leaving &&
      Math.hypot(goal.x - at.x, goal.y - at.y) < to.width * 0.45
    ) {
      leaving = true;
      onLand?.();
      layer
        .animate({ opacity: 0 }, { duration: 220, fill: "forwards" })
        .finished.then(end, end);
    }
  }, false);
  const end = () => {
    flight.stop();
    layer.remove();
  };

  const { at, goal } = flight;
  const start = middle(from);
  Object.assign(at, {
    ...start,
    size: Math.max(from.width, AWAY / 4) / wide,
    stir: 1,
  });
  goal.stir = 1;
  if (to) Object.assign(goal, { ...middle(to), size: to.width / wide });
  else {
    Object.assign(goal, {
      x: start.x + 36,
      y: start.y - RISE,
      size: AWAY / wide,
    });
    setTimeout(() => {
      goal.x = start.x + 120;
      goal.y = -AWAY * 3;
    }, PAUSE_MS);
  }
  document.body.append(layer);
  flight.wake();
}

// a supporter's own butterfly flies in place of the cover
export function useCarry() {
  const months = useAuth().identity.support?.months;
  useEffect(() => {
    if (months) new Image().src = butterflyPicture(months);
  }, [months]);
  return useCallback(
    (flight: Omit<Parameters<typeof carry>[0], "months">) =>
      carry({ ...flight, months }),
    [months],
  );
}
