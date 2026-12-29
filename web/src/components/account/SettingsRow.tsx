"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function SettingsSection({
  children,
  id,
  title,
}: {
  children: ReactNode;
  id: string;
  title: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className="border-t border-rule/60 pt-8 pb-10"
    >
      <h2
        className="scroll-mt-[calc(var(--header-height)+2rem)] text-name-s font-semibold tracking-[-0.02em] text-ink"
        id={id}
      >
        {title}
      </h2>
      <div className="mt-3 grid gap-1">{children}</div>
    </section>
  );
}

export function SettingsRow({
  action,
  children,
  label,
  note,
  open = false,
  value,
}: {
  action?: ReactNode;
  children?: ReactNode;
  label: string;
  note?: ReactNode;
  open?: boolean;
  value?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)_auto] bigtext:grid-cols-1">
      <h3 className="pt-1.5 text-ui text-mute max-sm:col-start-1 max-sm:pt-0">
        {label}
      </h3>
      <div
        className={cn(
          "min-w-0 max-sm:row-start-2 max-sm:mt-0.5",
          action ? "max-sm:col-start-1" : "max-sm:col-span-2 sm:col-span-2",
        )}
      >
        {value ? (
          <div className="flex min-h-control flex-wrap items-center gap-x-2.5 gap-y-1 text-article leading-snug wrap-anywhere text-ink max-sm:min-h-0">
            {value}
          </div>
        ) : null}
        {note ? <div className="text-meta text-mute">{note}</div> : null}
      </div>
      {action && !open ? (
        <div className="-mr-4 flex flex-wrap justify-end max-sm:row-span-2 max-sm:self-center bigtext:-ml-4 bigtext:row-auto bigtext:mr-0 bigtext:justify-start">
          {action}
        </div>
      ) : null}
      {open ? (
        <div className="col-span-full mt-4 mb-3 max-w-md sm:col-start-2">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function RowAction({
  about,
  children,
  className,
  loading,
  onClick,
}: {
  about: string;
  children: string;
  className?: string;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={`${children}: ${about}`}
      className={cn("text-ink", className)}
      loading={loading}
      onClick={onClick}
      variant="ghost"
    >
      {children}
    </Button>
  );
}
