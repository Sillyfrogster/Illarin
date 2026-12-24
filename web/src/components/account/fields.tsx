"use client";

import { Eye, EyeOff } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { Trouble } from "./request";

export const TALL = "h-11";

export const PASSWORD_MINIMUM = 10;

export const PASSWORD_HINT = `At least ${PASSWORD_MINIMUM} characters.`;

export function PasswordInput({
  className,
  onShown,
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  onShown?: (shown: boolean) => void;
}) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input
        autoCapitalize="none"
        className={cn("pr-11", className)}
        spellCheck={false}
        type={shown ? "text" : "password"}
        {...props}
      />
      <Button
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 my-auto hover:bg-transparent"
        onClick={() => {
          setShown(!shown);
          onShown?.(!shown);
        }}
        onMouseDown={(event) => event.preventDefault()}
        size="icon"
        variant="ghost"
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  );
}

export function useWait(trouble: Trouble | undefined) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const wait = trouble?.wait ?? 0;
    setLeft(wait);
    if (!wait) return;
    const ends = Date.now() + wait * 1000;
    const tick = setInterval(() => {
      const now = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
      setLeft(now);
      if (!now) clearInterval(tick);
    }, 250);
    return () => clearInterval(tick);
  }, [trouble]);
  return left;
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function Said({
  trouble,
  wait,
}: {
  trouble: Trouble | undefined;
  wait: number;
}) {
  if (!trouble || trouble.field || (trouble.wait && !wait)) return null;
  return (
    <p className="text-ui text-stop" role="alert">
      {trouble.error}
      {wait ? (
        <span aria-hidden="true" className="tabular-nums">
          {" "}
          Try again in {clock(wait)}.
        </span>
      ) : null}
    </p>
  );
}
