"use client";

import { type CSSProperties, useMemo } from "react";
import { usePage } from "@/components/work-page/page-context";
import { bedFor } from "./beds";
import { layAround, layBehind } from "./scenes";
import { useGarden } from "./use-garden";

export function useBedding() {
  const { picture, theme, view } = usePage();
  const garden = useGarden();
  const [first] = view.pictures;
  const { full } = theme.garden;
  const cover = picture(theme.top) ?? first;
  const bed = useMemo(() => bedFor(garden, full, cover), [cover, full, garden]);
  const lay = useMemo(
    () => ({ around: layAround(bed), behind: layBehind(bed) }),
    [bed],
  );
  const look = {
    "--stands": bed.tall.toFixed(2),
    "--stand": bed.foot.toFixed(2),
    "--reach-left": bed.reach.left.toFixed(2),
    "--reach-name": bed.reach.name.toFixed(2),
    "--reach-right": bed.reach.right.toFixed(2),
  } as CSSProperties;
  return { bed, cover, lay, look };
}
