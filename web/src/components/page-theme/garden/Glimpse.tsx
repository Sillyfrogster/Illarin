"use client";

import { usePage } from "@/components/work-page/page-context";
import { workDisplayName } from "@/lib/work-name";
import type { Order } from "./bake";
import { cropped, Standing } from "./Someone";
import type { Lay } from "./scenes";
import { useBaked } from "./use-baked";
import { useBedding } from "./use-bedding";
import { useGarden } from "./use-garden";

const WIDE = 360;
const ROOM = {
  axis: WIDE * 0.68,
  ground: WIDE * 0.075,
  unit: WIDE / 13,
  wide: WIDE,
};

export function Glimpse() {
  const { source, theme, view } = usePage();
  const { cover, figure, lay, look } = useBedding();
  const garden = useGarden();
  const drawn = (lay: Lay): Order => ({
    as: "scene",
    scene: {
      ...lay(ROOM, garden, { ...theme.garden, side: "right" }),
      breeze: false,
      density: 2,
      moves: false,
    },
  });
  const behind = useBaked(drawn(lay.behind));
  const around = useBaked(drawn(lay.around));
  return (
    <span aria-hidden="true" className="garden-glimpse" style={look}>
      {/* biome-ignore lint/performance/noImgElement: The flowers were drawn at the size they are shown. */}
      {behind ? <img alt="" className="glimpse-bed" src={behind} /> : null}
      {cover ? (
        <Standing cover={cover} figure={figure}>
          <div className="garden-picture" data-cut={cropped(figure)}>
            {/* biome-ignore lint/performance/noImgElement: The picture is already sized. */}
            <img alt="" src={figure ? figure.art : source(cover.thumb)} />
          </div>
        </Standing>
      ) : null}
      {/* biome-ignore lint/performance/noImgElement: The flowers were drawn at the size they are shown. */}
      {around ? <img alt="" className="glimpse-bed" src={around} /> : null}
      <span className="glimpse-name">{workDisplayName(view.name)}</span>
    </span>
  );
}
