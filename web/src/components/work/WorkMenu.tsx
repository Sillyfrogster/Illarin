"use client";

import { Flag, Layers, Link2, MoreHorizontal, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ReportDialog } from "@/components/report/ReportDialog";
import { AddToSetup } from "@/components/setup/AddToSetup";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import type { WorkDetail } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import type { ReportReason } from "@/lib/api/shapes";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";

export const REASONS: { value: ReportReason; label: string }[] = [
  { value: "minors", label: "Sexual content involving minors" },
  {
    value: "person",
    label: "Private details, or sexual content about a real person",
  },
  { value: "harmful", label: "Harms people’s devices or data" },
  { value: "harassment", label: "Harassment or hate" },
  { value: "stolen", label: "Someone else’s work" },
  { value: "adult", label: "Adult content that isn’t marked" },
  { value: "spam", label: "Spam or a scam" },
  { value: "other", label: "Something else" },
];

export function WorkMenu({
  work,
}: {
  work: Pick<WorkDetail, "creator" | "id" | "isNsfw" | "name" | "type">;
}) {
  const [adding, setAdding] = useState(false);
  const [reporting, setReporting] = useState(false);
  const href = workHref(work.id, work.name);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label="More" size="icon" variant="ghost">
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setAdding(true)}>
            <Layers aria-hidden="true" /> Add to a setup
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              const address = new URL(href, location.origin).href;
              void navigator.clipboard
                .writeText(address)
                .then(() => toast.success("Link copied"))
                .catch(() => toast.error(`Could not copy. ${address}`));
            }}
          >
            <Link2 aria-hidden="true" /> Copy link
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setReporting(true)}>
            <Flag aria-hidden="true" /> Report this{" "}
            {TYPE_LABELS[work.type].toLowerCase()}
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/takedown?work=${work.id}`}>
              <ShieldAlert aria-hidden="true" /> Ask for a takedown
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AddToSetup onOpenChange={setAdding} open={adding} work={work} />
      <ReportDialog
        creator={work.creator}
        name={workDisplayName(work.name)}
        onOpenChange={setReporting}
        open={reporting}
        reasons={REASONS.filter((one) => one.value !== "adult" || !work.isNsfw)}
        returnTo={href}
        takedown={`/takedown?work=${work.id}`}
        send={(report) =>
          ask<void>("POST", `/works/${work.id}/reports`, { body: report })
        }
      />
    </>
  );
}
