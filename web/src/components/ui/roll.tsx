import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

// the widest label sets the width, so nothing beside it moves when the word changes
export function Roll({
  children,
  className,
  id,
  widest,
}: {
  children: ReactNode;
  className?: string;
  id: string;
  widest?: ReactNode;
}) {
  const cell = "col-start-1 row-start-1 inline-flex items-center gap-2";
  return (
    <span
      className={cn(
        "inline-grid justify-items-center overflow-clip [clip-path:inset(-2px)]",
        className,
      )}
    >
      {widest ? (
        <span aria-hidden="true" className={cn(cell, "invisible")}>
          {widest}
        </span>
      ) : null}
      <AnimatePresence initial={false}>
        <motion.span
          animate={{ y: 0, opacity: 1 }}
          className={cell}
          exit={{ y: "-110%", opacity: 0 }}
          initial={{ y: "110%", opacity: 0 }}
          key={id}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
