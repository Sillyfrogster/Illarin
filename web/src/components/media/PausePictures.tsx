"use client";

import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pausePictures, usePaused } from "@/lib/moving";

export function PausePictures({ className }: { className?: string }) {
  const paused = usePaused();
  return (
    <Button
      aria-label={paused ? "Play moving pictures" : "Pause moving pictures"}
      className={cn("motion-reduce:hidden", className)}
      onClick={() => pausePictures(!paused)}
      size="icon"
    >
      {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
    </Button>
  );
}
