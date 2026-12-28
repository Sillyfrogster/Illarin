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
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    setWaiting(Boolean(trouble?.wait));
    if (!trouble?.wait) return;
    const over = setTimeout(() => setWaiting(false), trouble.wait * 1000);
    return () => clearTimeout(over);
  }, [trouble]);
  return waiting;
}

export function Said({
  trouble,
  wait,
}: {
  trouble: Trouble | undefined;
  wait?: boolean;
}) {
  if (!trouble || trouble.field || (trouble.wait && wait === false))
    return null;
  return (
    <p className="text-ui text-stop" role="alert">
      {trouble.error}
    </p>
  );
}
