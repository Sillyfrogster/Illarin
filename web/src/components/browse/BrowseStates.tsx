import type { ReactNode } from "react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { BrowseType } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { FORM_GRIDS, FORMS, type Form } from "./WorkList";

const SHAPES: Record<Form, string> = {
  covers: "aspect-3/4",
  listings: "h-36",
  screens: "aspect-[2160/1350]",
};

export function BrowseLoading({ type }: { type?: BrowseType }) {
  const form = type ? FORMS[type] : "covers";
  return (
    <output aria-label="Loading works" className={cn("grid", FORM_GRIDS[form])}>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((slot) => (
        <Skeleton className={cn("rounded-control", SHAPES[form])} key={slot} />
      ))}
    </output>
  );
}

/** Message is the empty state for a listing with nothing to show. */
export function Message({
  action,
  body,
  title,
}: {
  action?: ReactNode;
  body?: string;
  title: string;
}) {
  return (
    <Empty className="bg-deep">
      <EmptyHeader>
        <EmptyTitle as="h3">{title}</EmptyTitle>
        {body ? <EmptyDescription>{body}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
