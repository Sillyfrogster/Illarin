"use client";

import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Roll } from "@/components/ui/roll";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ring } from "@/lib/ring";

export function FollowToggle({
  brings,
  change,
  following,
  startNow = false,
  variant,
}: {
  brings: string;
  change: (start: boolean) => Promise<string | undefined>;
  following: boolean;
  startNow?: boolean;
  variant?: "primary" | "secondary";
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [wanted, setWanted] = useState<boolean>();
  const [trouble, setTrouble] = useState("");
  const [over, setOver] = useState(false);
  const on = wanted ?? following;

  async function press(touched = false) {
    if (wanted !== undefined) return;
    const start = !following;
    setWanted(start);
    setOver(false);
    setTrouble("");
    if (start) {
      ring(button.current?.querySelector("svg"));
      ring(document.querySelector("[data-inbox-bell]"), 220);
    }
    const failed = await change(start);
    if (start && touched && !failed) toast(`You’ll hear about ${brings}.`);
    setTrouble(failed ?? "");
    setWanted(undefined);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a press made before signing in is carried out once
  useEffect(() => {
    if (startNow) void press();
  }, [startNow]);

  const words = on ? (over ? "Unfollow" : "Following") : "Follow";
  return (
    <div className="min-w-0">
      <Tooltip
        content={on ? `You hear about ${brings}` : `Hear about ${brings}`}
        side="bottom"
      >
        <Button
          aria-label={on ? "Following" : "Follow"}
          aria-pressed={on}
          className={cn(
            "duration-240",
            on &&
              "bg-accent-wash text-accent hover:bg-accent-wash hover:text-accent",
          )}
          data-follow=""
          onClick={(event) =>
            void press(
              (event.nativeEvent as PointerEvent).pointerType === "touch",
            )
          }
          onPointerEnter={(event) =>
            setOver(event.pointerType === "mouse" && following)
          }
          onPointerLeave={() => setOver(false)}
          ref={button}
          variant={on ? "secondary" : variant}
        >
          <Bell
            aria-hidden="true"
            className={cn(
              "transition-[fill,translate] duration-240 ease-(--ease-wipe)",
              on ? "fill-current" : "translate-x-[0.7em] fill-transparent",
            )}
          />
          <Roll id={words} widest="Following">
            {words}
          </Roll>
        </Button>
      </Tooltip>
      {trouble ? (
        <p className="mt-2 font-ui text-meta text-stop" role="alert">
          {trouble}
        </p>
      ) : null}
    </div>
  );
}
