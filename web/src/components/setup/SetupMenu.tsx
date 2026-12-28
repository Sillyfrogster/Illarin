"use client";

import {
  Flag,
  Globe,
  Link2,
  MoreHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ReportDialog } from "@/components/report/ReportDialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { REASONS } from "@/components/work/WorkMenu";
import { ask } from "@/lib/api/request";
import { setupHref, setupName } from "@/lib/setups";
import { changeSetup, useSetup } from "./setup-context";

export function SetupMenu() {
  const { act, setup } = useSetup();
  const router = useRouter();
  const [open, setOpen] = useState<"delete" | "report">();
  const href = setupHref(setup.id, setup.name);
  const name = setupName(setup.name);
  const shared = setup.place !== "draft" && !setup.takedown;
  const other = setup.place === "listed" ? "unlisted" : "listed";

  async function remove() {
    setOpen(undefined);
    if (!(await act({ act: "delete" }))) return;
    router.push(`/@${setup.maker}`);
    toast(`${name} deleted. You can restore it for 30 days.`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error } = await changeSetup(setup.id, { act: "restore" });
          if (error) toast.error(error);
          else router.refresh();
        },
      },
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button aria-label="More" size="icon" variant="ghost" />}
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {shared ? (
            <DropdownMenuItem
              onClick={() => {
                const address = new URL(href, location.origin).href;
                void navigator.clipboard
                  .writeText(address)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error(`That wasn't copied. ${address}`));
              }}
            >
              <Link2 aria-hidden="true" /> Copy link
            </DropdownMenuItem>
          ) : null}
          {setup.isOwner ? (
            <>
              {shared ? (
                <DropdownMenuItem
                  onClick={() => void act({ act: "place", place: other })}
                >
                  {other === "listed" ? (
                    <Globe aria-hidden="true" />
                  ) : (
                    <Link2 aria-hidden="true" />
                  )}
                  Make it {other === "listed" ? "public" : "unlisted"}
                </DropdownMenuItem>
              ) : null}
              {setup.waiting ? (
                <DropdownMenuItem onClick={() => void act({ act: "discard" })}>
                  <Undo2 aria-hidden="true" /> Discard changes
                </DropdownMenuItem>
              ) : null}
              {setup.takedown ? null : (
                <DropdownMenuItem
                  className="text-stop"
                  onClick={() => setOpen("delete")}
                >
                  <Trash2 aria-hidden="true" /> Delete
                </DropdownMenuItem>
              )}
            </>
          ) : (
            <DropdownMenuItem onClick={() => setOpen("report")}>
              <Flag aria-hidden="true" /> Report this setup
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportDialog
        creator={setup.maker}
        name={name}
        onOpenChange={(next) => setOpen(next ? "report" : undefined)}
        open={open === "report"}
        reasons={REASONS}
        returnTo={href}
        send={(report) =>
          ask<void>("POST", `/setups/${setup.id}/reports`, { body: report })
        }
      />
      <AlertDialog
        onOpenChange={(next) => setOpen(next ? "delete" : undefined)}
        open={open === "delete"}
      >
        <AlertDialogContent>
          <AlertDialogTitle>Delete this setup?</AlertDialogTitle>
          <AlertDialogDescription>
            You can restore it for 30 days. The works in it stay where they are.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogCancel>
            <Button onClick={() => void remove()} variant="stop">
              Delete setup
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
