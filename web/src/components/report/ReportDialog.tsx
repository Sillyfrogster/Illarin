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
import { Input, Textarea } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import type { Answer } from "@/lib/api/request";
import type { ReportReason, ReportRequest } from "@/lib/api/shapes";
import { useAuth } from "@/lib/auth";
import { CONTACT_EMAIL } from "@/lib/contact";
import { signInHref } from "@/lib/sign-in";

export function ReportDialog({
  creator,
  name,
  onOpenChange,
  open,
  reasons,
  returnTo,
  send,
  takedown,
}: {
  creator: string;
  name: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  reasons: readonly { value: ReportReason; label: string }[];
  returnTo: string;
  send: (report: ReportRequest) => Promise<Answer<void>>;
  takedown?: string;
}) {
  const { account } = useAuth();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [original, setOriginal] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [trouble, setTrouble] = useState<{ field?: string; line: string }>();
  const staff = account?.role === "admin" || account?.role === "moderator";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason) return setTrouble({ line: "Choose what is wrong." });
    setState("sending");
    setTrouble(undefined);
    const { error, refusal } = await send({ note, original, reason });
    if (error) setTrouble({ field: refusal?.field, line: error });
    setState(error ? "idle" : "sent");
  }

  return (
    <Dialog
      onOpenChange={(next) => {
        if (next && state === "sent") setState("idle");
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent className="overflow-y-auto p-6">
        <DialogTitle className="pr-10 text-section font-semibold [overflow-wrap:anywhere]">
          {state === "sent" ? "Report sent" : `Report ${name}`}
        </DialogTitle>
        {state === "sent" ? (
          <>
            <DialogDescription className="mt-2 text-ui text-mute">
              Illarin’s staff will read it and send you a message here when
              they’re done. @{creator} is not told who sent it.
            </DialogDescription>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Button onClick={() => onOpenChange(false)} variant="primary">
                Close
              </Button>
              {staff ? (
                <Button render={<Link href="/staff/reports" />}>
                  Open reports
                </Button>
              ) : null}
            </div>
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
            <Button
              render={<Link href={signInHref(returnTo, "report")} />}
              className="mt-6 w-fit"
              variant="primary"
            >
              Sign in
            </Button>
          </>
        ) : (
          <form className="grid gap-5" onSubmit={submit}>
            <DialogDescription className="mt-2 text-ui text-mute">
              Illarin’s staff read every report. @{creator} is not told who sent
              it.
            </DialogDescription>
            <RadioGroup
              aria-label="What is wrong"
              className="max-w-none"
              onValueChange={(next) => {
                setReason(next);
                setTrouble(undefined);
              }}
              options={reasons}
              value={reason}
            />
            {takedown && (reason === "stolen" || reason === "person") ? (
              <p className="rounded-control bg-fill p-3 text-ui text-ink">
                {reason === "stolen"
                  ? "Is it your own work?"
                  : "Is it a sexual picture of you?"}{" "}
                <Link
                  className="text-accent underline-offset-4 hover:underline"
                  href={`${takedown}&about=${reason === "stolen" ? "copyright" : "picture"}`}
                >
                  Ask for a takedown
                </Link>{" "}
                instead, and we act within 48 hours.
              </p>
            ) : null}
            {reason === "stolen" ? (
              <Field
                label="Link to the original, if you have one"
                trouble={trouble?.field === "original" ? trouble.line : ""}
              >
                <Input
                  inputMode="url"
                  maxLength={500}
                  onChange={(event) => setOriginal(event.target.value)}
                  placeholder="https://"
                  value={original}
                />
              </Field>
            ) : null}
            <Field
              label="What should staff look at?"
              trouble={trouble?.field === "note" ? trouble.line : ""}
            >
              <Textarea
                maxLength={1000}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                value={note}
              />
            </Field>
            {trouble && !/note|original/.test(trouble.field ?? "") ? (
              <p className="text-ui text-stop" role="alert">
                {trouble.line}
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
