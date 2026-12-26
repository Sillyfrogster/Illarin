"use client";

import { lazy, type ReactNode, Suspense } from "react";
import type { Spot } from "@/lib/text-spot";
import { usePage } from "./page-context";

export const loadLiveText = () =>
  import("./LiveText").then((all) => ({ default: all.LiveText }));
const LiveText = lazy(loadLiveText);

type Own = { value: string; write: (text: string) => void };
export type EditableProps = {
  // names the button shown while there is no text to click on
  add?: string;
  children?: ReactNode;
  className?: string;
  label: string;
  onEdit?: () => void;
  onRemove?: () => void;
  // a text the page keeps itself, instead of one in the file
  own?: Own;
  single?: boolean;
  spot?: Spot;
};

export function Editable(props: EditableProps) {
  const { writing } = usePage();
  const reaches = props.spot || props.own || props.onEdit;
  if (!writing || !reaches) return props.children;
  return (
    <Suspense fallback={props.children}>
      <LiveText {...props} />
    </Suspense>
  );
}
