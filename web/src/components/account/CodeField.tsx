"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";

const DIGITS = 6;

export const codeReady = (code: string) =>
  /^\d{6}$/.test(code) || code.replace(/[\s-]/g, "").length === 10;

export function CodeField({
  autoFocus,
  backup = true,
  label = "Code from your authenticator app",
  onChange,
  onFull,
  trouble,
  value,
}: {
  autoFocus?: boolean;
  backup?: boolean;
  label?: string;
  onChange: (code: string) => void;
  onFull?: (code: string) => void;
  trouble?: string;
  value: string;
}) {
  const [spare, setSpare] = useState(false);
  return (
    <Field
      label={spare ? "Backup code" : label}
      trailing={
        backup ? (
          <Button
            className="text-meta"
            onClick={() => {
              setSpare(!spare);
              onChange("");
            }}
            variant="link"
          >
            {spare ? "Use your app" : "Use a backup code"}
          </Button>
        ) : null
      }
      trouble={trouble}
    >
      <Input
        autoCapitalize="none"
        autoComplete={spare ? "off" : "one-time-code"}
        autoFocus={autoFocus}
        className={cn(
          "h-14 text-center text-name-m tabular-nums",
          spare
            ? "tracking-[0.12em] placeholder:tracking-[0.12em]"
            : "tracking-[0.4em] indent-[0.4em]",
        )}
        inputMode={spare ? "text" : "numeric"}
        key={String(spare)}
        maxLength={spare ? 11 : DIGITS + 1}
        name="code"
        onChange={(event) => {
          const typed = event.target.value;
          const code = spare
            ? typed.toLowerCase()
            : typed.replace(/\D/g, "").slice(0, DIGITS);
          onChange(code);
          if (!spare && code.length === DIGITS) onFull?.(code);
        }}
        placeholder={spare ? "xxxxx-xxxxx" : undefined}
        spellCheck={false}
        value={value}
      />
    </Field>
  );
}
