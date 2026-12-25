"use client";

import { type RefObject, useEffect, useRef } from "react";
import { usePage } from "@/components/work-page/page-context";
import { still } from "@/lib/still";
import { type Bedding, plant } from "./gardener";
import type { Lay, Room } from "./scenes";
import type { Grows, Told } from "./stage";
import { useGarden } from "./use-garden";

const NEAR = "120% 0px";
const POINTED_MS = 15;

function roomOf(box: HTMLElement): Room | undefined {
  const own = box.getBoundingClientRect();
  const [rule, low] = [...box.querySelectorAll(".bed-rule")].map((one) =>
    one.getBoundingClientRect(),
  );
  if (!own.width || !rule?.width) return undefined;
  return {
    axis: rule.left - own.left,
    ground: own.bottom - rule.bottom,
    low: low?.width ? own.bottom - low.bottom : undefined,
    unit: rule.width,
    wide: own.width,
  };
}

export function Bed({
  grows,
  lay,
  onTold,
}: {
  grows: Grows;
  lay: Lay;
  onTold?: (told: Told) => void;
}) {
  const { theme } = usePage();
  const garden = useGarden();
  const box = useRef<HTMLDivElement>(null);
  const bed = useRef<Bedding>(undefined);
  const now = { garden, grows, lay, onTold, planting: theme.garden };
  const newest = useRef(now);
  newest.current = now;

  useEffect(() => {
    const here = box.current;
    if (!here) return;
    const quiet = still();
    const sceneNow = () => {
      const { garden, lay, planting } = newest.current;
      const room = roomOf(here);
      if (!room) return undefined;
      const scene = lay(room, garden, planting);
      here.style.setProperty("--tall", `${scene.high}px`);
      return quiet ? { ...scene, breeze: false, moves: false } : scene;
    };
    const change = () => {
      const scene = bed.current && sceneNow();
      if (scene) bed.current?.change(scene);
    };
    const near = new IntersectionObserver(
      ([one]) => {
        if (!one.isIntersecting || bed.current) return;
        const scene = sceneNow();
        if (!scene) return;
        near.disconnect();
        bed.current = plant(here, scene, newest.current.grows, (told) =>
          newest.current.onTold?.(told),
        );
        seen.observe(here);
      },
      { rootMargin: NEAR },
    );
    const seen = new IntersectionObserver(([one]) =>
      bed.current?.see(one.isIntersecting),
    );
    const sized = new ResizeObserver(change);
    near.observe(here);
    sized.observe(here);
    here.addEventListener("replant", change);
    return () => {
      near.disconnect();
      seen.disconnect();
      sized.disconnect();
      here.removeEventListener("replant", change);
      bed.current?.clear();
      bed.current = undefined;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: The bed is planted again whenever one of these changes.
  useEffect(() => {
    box.current?.dispatchEvent(new Event("replant"));
  }, [garden, lay, theme.garden]);

  useEffect(() => {
    bed.current?.grow(grows);
  }, [grows]);

  usePointing(box, bed, theme.garden.breeze);

  return (
    <div aria-hidden="true" className="garden-bed" ref={box}>
      <i className="bed-rule" />
      <i className="bed-rule" data-low />
    </div>
  );
}

function usePointing(
  box: RefObject<HTMLElement | null>,
  bed: RefObject<Bedding | undefined>,
  on: boolean,
) {
  useEffect(() => {
    const here = box.current;
    const field = here?.closest<HTMLElement>(".garden-field");
    if (
      !on ||
      !here ||
      !field ||
      still() ||
      !matchMedia("(hover: hover)").matches
    )
      return;
    let last = 0;
    const point = ({ clientX, clientY, timeStamp }: PointerEvent) => {
      if (timeStamp - last < POINTED_MS) return;
      last = timeStamp;
      const own = here.getBoundingClientRect();
      bed.current?.point([clientX - own.left, own.bottom - clientY]);
    };
    const leave = () => bed.current?.point();
    field.addEventListener("pointermove", point, { passive: true });
    field.addEventListener("pointerleave", leave);
    return () => {
      field.removeEventListener("pointermove", point);
      field.removeEventListener("pointerleave", leave);
    };
  }, [bed, box, on]);
}
