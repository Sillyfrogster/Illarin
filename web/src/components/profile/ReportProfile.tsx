"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { reportProfile } from "@/lib/api/profile";
import { useAuth } from "@/lib/auth";
import { CONTACT_EMAIL } from "@/lib/contact";
import { useProfile } from "./profile-context";

const REASONS = [
  { value: "minors", label: "Sexual content involving minors" },
  {
    value: "person",
    label: "Private details, or sexual content about a real person",
  },
  { value: "harassment", label: "Harassment or hate" },
  { value: "stolen", label: "Posts other people’s work as their own" },
  { value: "impersonation", label: "Pretends to be someone else" },
  { value: "spam", label: "Spam or a scam" },
  { value: "other", label: "Something else" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

export function ReportProfile({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const { account } = useAuth();
  const { profile } = useProfile();
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [trouble, setTrouble] = useState("");

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!reason) {
      setTrouble("Choose what is wrong with this profile.");
      return;
    }
    setState("sending");
    setTrouble("");
    const { error } = await reportProfile(profile.handle, { note, reason });
    setTrouble(error ?? "");
    setState(error ? "idle" : "sent");
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="overflow-y-auto p-6">
        <DialogTitle className="pr-10 text-section font-semibold">
          {state === "sent"
            ? "Report sent"
            : `Report ${profile.displayName.trim() || profile.handle}`}
        </DialogTitle>
        {state === "sent" ? (
          <>
            <DialogDescription className="mt-2 text-ui text-mute">
              Illarin’s staff will read it. @{profile.handle} is not told who
              sent it.
            </DialogDescription>
            <Button
              className="mt-6 w-fit"
              onClick={() => onOpenChange(false)}
              variant="primary"
            >
              Close
            </Button>
          </>
        ) : account === null ? (
          <>
            <DialogDescription className="mt-2 text-ui text-mute">
              Sign in to send a report, or write to{" "}
              <a
                className="text-accent hover:underline"
                href={`mailto:${CONTACT_EMAIL}`}
              >
                {CONTACT_EMAIL}
              </a>
              .
            </DialogDescription>
            <Button asChild className="mt-6 w-fit" variant="primary">
              <Link
                href={`/sign-in?returnTo=${encodeURIComponent(`/@${profile.handle}`)}`}
              >
                Sign in
              </Link>
            </Button>
          </>
        ) : (
          <form className="grid gap-5" onSubmit={send}>
            <DialogDescription className="mt-2 text-ui text-mute">
              Illarin’s staff read every report. @{profile.handle} is not told
              who sent it.
            </DialogDescription>
            <RadioGroup
              aria-label="What is wrong"
              className="max-w-none"
              onValueChange={(next) => {
                setReason(next);
                setTrouble("");
              }}
              options={REASONS}
              value={reason}
            />
            <Field label="What should staff look at?">
              <Textarea
                maxLength={1000}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                value={note}
              />
            </Field>
            {trouble ? (
              <p className="text-ui text-stop" role="alert">
                {trouble}
              </p>
            ) : null}
            <Button
              className="w-fit"
              loading={state === "sending"}
              type="submit"
              variant="primary"
            >
              Send report
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
