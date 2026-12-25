"use client";

import {
  Bold,
  Code,
  Italic,
  Link,
  List,
  ListOrdered,
  TextQuote,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import type { MarkdownAction } from "@/lib/markdown-edit";

const TOOLS = [
  { action: "bold", Icon: Bold, label: "Bold" },
  { action: "italic", Icon: Italic, label: "Italic" },
  { action: "link", Icon: Link, label: "Link" },
  { action: "bullet", Icon: List, label: "List" },
  { action: "numbered", Icon: ListOrdered, label: "Numbered list" },
  { action: "quote", Icon: TextQuote, label: "Quote" },
  { action: "code", Icon: Code, label: "Code" },
] as const;

export function Formatting({
  onFormat,
}: {
  onFormat: (action: MarkdownAction) => void;
}) {
  return (
    <div
      aria-label="Formatting"
      className="sticky top-2 z-1 mb-2 -ml-2 flex w-fit gap-0.5 rounded-(--radius-control) bg-field"
      role="toolbar"
    >
      {TOOLS.map(({ action, Icon, label }) => (
        <Tooltip content={label} key={action}>
          <Button
            aria-label={label}
            onClick={() => onFormat(action)}
            onMouseDown={(event) => event.preventDefault()}
            size="icon-compact"
            variant="ghost"
          >
            <Icon aria-hidden="true" />
          </Button>
        </Tooltip>
      ))}
    </div>
  );
}
