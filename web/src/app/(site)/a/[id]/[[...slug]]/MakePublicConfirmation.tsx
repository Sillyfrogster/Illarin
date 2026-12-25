"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function MakePublicConfirmation({
  prompts,
  keepsAPrivatePrompt,
  pending,
  onKeepPrivate,
  onMakePublic,
  replacement = false,
}: {
  prompts: string[];
  keepsAPrivatePrompt: boolean;
  pending: boolean;
  onKeepPrivate: () => void;
  onMakePublic: () => void;
  replacement?: boolean;
}) {
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!open) onKeepPrivate();
      }}
      open
    >
      <AlertDialogContent>
        <AlertDialogTitle>Make these prompts public?</AlertDialogTitle>
        <AlertDialogDescription>
          {replacement ? "Applying this file" : "Saving"} makes{" "}
          {namePrompts(prompts)} public. Once you publish, visitors can read
          them in this version and older ones.
          {keepsAPrivatePrompt
            ? ""
            : " With no private prompts left, this preset downloads as a file again."}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button disabled={pending} variant="ghost">
              Keep private
            </Button>
          </AlertDialogCancel>
          <Button loading={pending} onClick={onMakePublic} variant="stop">
            {replacement ? "Apply and make public" : "Make public"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function namePrompts(names: string[]): string {
  if (names.length < 2) return names[0] ?? "this prompt";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
