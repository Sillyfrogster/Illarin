"use client";

import { useInView } from "framer-motion";
import { ArrowRight } from "lucide-react";
import {
  type CSSProperties,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from "react";
import { within } from "@/components/brand/flight";
import { Button } from "@/components/ui/button";
import { EntryPreview } from "@/components/work-page/EntryPreview";
import { found } from "@/components/work-page/find";
import { usePage } from "@/components/work-page/page-context";
import { SearchBox } from "@/components/work-page/SearchBox";
import { Section } from "@/components/work-page/Section";
import type { Plant } from "@/lib/garden";
import { readsWell } from "@/lib/page-view";
import { plateOf } from "./parts";
import { PLANTS, SHADOW } from "./plants";
import { useParts } from "./use-baked";
import { useGarden } from "./use-garden";

const PARTS = ["plate"] as const;

const LABELS = 8;
const FEW = 12;
const FOUND = 9;

// in flower heads, and the same as the plate's measures in garden.css
const TALL = 5.14;
const SUNK = 0.42;
const FROM = 0.42;
const ROW = 1.0875;
const INSIDE = 0.06;
const BESIDE = 1.5;

function plated({ h, root, sides = [], w }: Plant) {
  const fit = (TALL + SUNK) / h;
  const left = w * root;
  const right = w * (1 - root);
  const over = (far: number, near: number) =>
    within(far * fit - BESIDE, 0, ((far - near) * fit) / 2);
  const foot = over(left, right) - over(right, left);
  const ends = Array.from({ length: LABELS }, (_, at) => {
    const onRight = at % 2;
    const y = FROM + (Math.floor(at / 2) + onRight / 2) * ROW;
    const row = Math.floor((1 - (TALL + SUNK - y) / (h * fit)) * sides.length);
    const near = sides
      .slice(Math.max(0, row - 1), row + 2)
      .flatMap((side) => (side ? [onRight ? side[1] : -side[0]] : []));
    const reach = near.length ? Math.min(...near) * fit : 0;
    return reach + (onRight ? foot : -foot) - INSIDE;
  });
  return { ends, fit, foot };
}

export function Specimen() {
  const { content, opensEditor, open } = usePage();
  const own = PLANTS[plateOf(useGarden().flower)];
  const { lore } = content;
  const [wanted, setWanted] = useState("");
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const plate = useRef<HTMLDivElement>(null);
  const seen = useInView(plate, { once: true, amount: 0.25 });
  useParts(PARTS, useInView(plate, { once: true, margin: "100% 0px" }), plate);
  const picked = useMemo(() => {
    const good = lore.filter(readsWell);
    return good.length >= Math.min(LABELS, lore.length) ? good : lore;
  }, [lore]);
  const list = useMemo(
    () => (query ? found(lore, query) : picked),
    [lore, picked, query],
  );
  if (!lore.length) return null;
  const { ends, fit, foot } = own ? plated(own) : { ends: [], fit: 1, foot: 0 };
  return (
    <Section
      action={
        lore.length > FEW ? (
          <SearchBox
            className="w-full @lg:w-80"
            label="Search the lorebook"
            onChange={setWanted}
            total={lore.length}
            value={wanted}
          />
        ) : null
      }
      id="lorebook"
      title="Lorebook"
    >
      {query ? (
        <ul className="hand found">
          {list.slice(0, FOUND).map((one) => (
            <EntryPreview entry={one} key={one.id} query={query} />
          ))}
        </ul>
      ) : (
        <div className="plate" data-seen={seen} ref={plate}>
          {own ? (
            <span
              aria-hidden="true"
              className="plate-plant"
              style={
                {
                  "--w": ((own.w + SHADOW * 2) * fit).toFixed(3),
                  "--h": ((own.h + SHADOW * 2) * fit).toFixed(3),
                  "--root": (own.root * own.w + SHADOW) / (own.w + SHADOW * 2),
                  "--foot": foot.toFixed(3),
                  "--under": (SHADOW * fit).toFixed(3),
                } as CSSProperties
              }
            />
          ) : null}
          <ul
            className="plate-labels"
            style={
              Object.fromEntries(
                ends.map((end, at) => [`--end-${at}`, end.toFixed(3)]),
              ) as CSSProperties
            }
          >
            {list.slice(0, LABELS).map((one, place) => (
              <EntryPreview entry={one} key={one.id} place={place} query="" />
            ))}
          </ul>
        </div>
      )}
      {list.length ? null : (
        <p className="py-8 text-mute">No entry mentions “{wanted.trim()}”.</p>
      )}
      {query ? (
        list.length > FOUND ? (
          <p className="mt-9 text-ui text-mute">
            {(list.length - FOUND).toLocaleString("en-US")} more
          </p>
        ) : null
      ) : opensEditor ? null : (
        <div className="plate-foot">
          <Button className="font-semibold" onClick={() => open("")}>
            {lore.length > LABELS
              ? `See all ${lore.length.toLocaleString("en-US")} entries`
              : "Open the lorebook"}
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </Section>
  );
}
