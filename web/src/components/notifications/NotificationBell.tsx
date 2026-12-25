"use client";

import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { bellLabel, shownCount } from "@/lib/notification-inbox";
import { ring } from "@/lib/ring";
import { NotificationPanel } from "./NotificationPanel";
import { useUnreadCount } from "./use-inbox";

export function NotificationBell() {
  const { account } = useAuth();
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const bell = useRef<SVGSVGElement>(null);
  const count = useUnreadCount();
  const before = useRef(count);
  const lastShown = useRef(count);
  if (count > 0) lastShown.current = count;

  useEffect(() => {
    if (count > before.current) ring(bell.current, 200);
    before.current = count;
  }, [count]);

  if (account === undefined) return <span className="block size-control" />;
  if (!account) return null;

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          aria-label={bellLabel(count)}
          className={cn(
            "bell gap-0 rounded-full px-[calc((var(--control)-1.125rem)/2)] text-ink duration-240 [&_svg]:size-4.5",
            count > 0 &&
              "bg-accent-wash text-accent hover:bg-accent-wash hover:text-accent opened:bg-accent-wash opened:text-accent",
          )}
          data-new={count > 0}
          variant="ghost"
        >
          <Bell aria-hidden="true" data-inbox-bell="" ref={bell} />
          <span aria-hidden="true" className="bell-count">
            <span>{shownCount(lastShown.current)}</span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="flex max-h-[min(var(--radix-popover-content-available-height),46rem)] w-[min(27rem,calc(100vw-1rem))] flex-col overflow-hidden p-0"
        collisionPadding={8}
        onInteractOutside={(event) => {
          if ((event.target as Element).closest(".toast"))
            event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        <NotificationPanel
          clearing={clearing}
          onLeave={() => setOpen(false)}
          setClearing={setClearing}
        />
      </PopoverContent>
    </Popover>
  );
}
