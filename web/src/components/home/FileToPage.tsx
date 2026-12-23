"use client";

import { MotionConfig, motion } from "framer-motion";
import { Download } from "lucide-react";
import type { HomeWork } from "@/lib/home-works";

const EASE = [0.22, 1, 0.36, 1] as const;

const fileName = (name: string) =>
  `${name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 22)}.png`;

export function FileToPage({
  about,
  line,
  work,
}: {
  about: string;
  line?: string;
  work: HomeWork;
}) {
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: 18 },
    transition: { delay, duration: 0.5, ease: EASE },
    viewport: { amount: 0.6, once: true },
    whileInView: { opacity: 1, y: 0 },
  });
  return (
    <MotionConfig reducedMotion="user">
      <div aria-hidden="true" className="made">
        <motion.div
          className="made-page"
          initial={{ opacity: 0.4, scale: 0.94 }}
          transition={{ duration: 0.7, ease: EASE }}
          viewport={{ amount: 0.6, once: true }}
          whileInView={{ opacity: 1, scale: 1 }}
        >
          <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
            <motion.span className="text-ui text-mute" {...rise(0.55)}>
              {work.creator}
            </motion.span>
            <motion.span
              className="text-title leading-tight font-semibold text-ink"
              {...rise(0.62)}
            >
              {work.name}
            </motion.span>
            <motion.span
              className="line-clamp-3 text-ui leading-normal text-ink/75"
              {...rise(0.69)}
            >
              {about}
            </motion.span>
            {line ? (
              <motion.span
                className="line-clamp-3 rounded-[16px] rounded-bl-[4px] bg-accent-wash px-4 py-2.5 text-ui leading-snug font-medium text-ink"
                {...rise(0.76)}
              >
                {line}
              </motion.span>
            ) : null}
            <motion.span
              className="mt-2 flex h-9 items-center gap-2 rounded-control bg-action px-4 text-ui font-medium text-on-accent"
              {...rise(0.83)}
            >
              <Download className="size-4" /> Download
            </motion.span>
          </div>
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <motion.img
            alt=""
            className="made-cover"
            initial={{ rotate: -7, scale: 0.72, x: "-150%", y: "22%" }}
            src={work.cover}
            transition={{ delay: 0.2, duration: 0.95, ease: EASE }}
            viewport={{ amount: 0.6, once: true }}
            whileInView={{ rotate: 0, scale: 1, x: 0, y: 0 }}
          />
        </motion.div>
        <div className="made-file">
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img alt="" src={work.cover} />
          <span className="truncate">{fileName(work.name)}</span>
        </div>
      </div>
    </MotionConfig>
  );
}
