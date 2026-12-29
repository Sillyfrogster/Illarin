"use client";

import { motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, useState } from "react";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { lookCrop } from "@/lib/looks";
import type { Picture } from "@/lib/work-view";
import { usePage } from "./page-context";

const SWEEP = { duration: 0.9, ease: [0.5, 0, 0.2, 1] } as const;

// both covers stay drawn during a sweep
export function Cover({
  className,
  moving,
  shown,
  style,
}: {
  className?: string;
  moving?: string;
  shown: Picture;
  style?: CSSProperties;
}) {
  const { look, view } = usePage();
  const still = useReducedMotion();
  const [under, setUnder] = useState(look);
  const [latest, setLatest] = useState(look);
  if (latest !== look) {
    setUnder(latest);
    setLatest(look);
  }
  const draw = (one: typeof look, over = false) => (
    <Drawn
      alt={over ? "" : view.name}
      className={className}
      moving={one ? undefined : moving}
      picture={one?.picture ?? shown}
      style={one ? lookCrop(one) : style}
    />
  );
  return (
    <>
      {draw(under)}
      {under === look ? null : (
        <motion.span
          animate={{ "--sweep": "135%" }}
          className="look-over"
          initial={{ "--sweep": "0%" }}
          key={look?.id ?? "cover"}
          onAnimationComplete={() => setUnder(look)}
          transition={still ? { duration: 0 } : SWEEP}
        >
          {draw(look, true)}
        </motion.span>
      )}
    </>
  );
}

function Drawn({
  alt,
  className,
  moving,
  picture,
  style,
}: {
  alt: string;
  className?: string;
  moving?: string;
  picture: Picture;
  style?: CSSProperties;
}) {
  const { source } = usePage();
  return (
    <PhoneCopy
      url={moving ? undefined : picture.medium && source(picture.medium)}
    >
      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
      <img
        alt={alt}
        className={className}
        fetchPriority="high"
        src={moving ?? source(picture.url)}
        style={style}
      />
    </PhoneCopy>
  );
}
