"use client";

import { ShieldOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { ClaimWords } from "@/components/takedown/ClaimWords";
import { When } from "@/components/takedown/when";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import type { BrowseType, WorkDetail } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import { takedownPath } from "@/lib/takedown";
import { CLAIMS_ALLOWED, type Claim } from "@/lib/takedowns";
import { TYPE_LABELS } from "@/lib/work-types";

const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function TakedownNotice({
  claim,
  subject,
  waiting,
}: {
  claim?: Claim;
  subject: Pick<WorkDetail, "id" | "isOwner" | "takedown"> & {
    type: BrowseType | "setup";
  };
  waiting?: boolean;
}) {
  const { id, isOwner, takedown, type } = subject;
  if (!takedown) return null;
  const { step } = takedown;
  const kind = type === "setup" ? type : TYPE_LABELS[type].toLowerCase();
  const again = (
    <AskAgain
      at={`${takedownPath(subject)}/again`}
      claimed={Boolean(claim)}
      kind={kind}
      waiting={waiting}
    />
  );
  return (
    <section
      aria-labelledby="takedown-heading"
      className="mb-5 max-w-[46ch] rounded-plate bg-stop-wash p-4"
    >
      <h2
        className="flex items-center gap-2 text-ui font-semibold text-ink"
        id="takedown-heading"
      >
        <ShieldOff aria-hidden="true" className="size-4 shrink-0 text-stop" />
        {claim
          ? "Taken down for a copyright claim"
          : `Illarin staff took this ${kind} down`}
      </h2>
      {claim && type !== "setup" ? (
        <div className="mt-2">
          <ClaimWords claim={claim} type={type} />
        </div>
      ) : (
        <p className="mt-2 text-ui whitespace-pre-wrap [overflow-wrap:anywhere] text-ink">
          {takedown.reason}
        </p>
      )}
      <p className="mt-2 text-meta text-ink/75">
        {DAY.format(new Date(takedown.at))}.{" "}
        {isOwner
          ? "Only you and Illarin staff can open it."
          : "Only its creator and staff can open it."}
      </p>
      {!isOwner ? (
        <Button
          render={<Link href={`/staff/removed?open=${id}`} />}
          className="mt-4"
          size="compact"
        >
          Open in staff
        </Button>
      ) : claim && claim.state !== "down" ? (
        <Contested claim={claim} kind={kind} />
      ) : step === "open" && claim ? (
        <>
          <div className="mt-4 border-t border-ink/15 pt-4">
            <h3 className="text-ui font-semibold text-ink">
              If {claim.claimant} is wrong
            </h3>
            <p className="mt-1 text-ui text-ink">
              Dispute the claim, and it comes back in 14 days unless they go to
              court.
            </p>
            <Button
              render={<Link href={`/takedown/dispute/${id}`} />}
              className="mt-3"
              size="compact"
            >
              Dispute the claim
            </Button>
          </div>
          <div className="mt-4 border-t border-ink/15 pt-4">
            <h3 className="text-ui font-semibold text-ink">
              If {claim.claimant} is right
            </h3>
            {again}
          </div>
          <p className="mt-4 border-t border-ink/15 pt-4 text-ui text-ink">
            {claim.count >= CLAIMS_ALLOWED
              ? `You have ${claim.count} upheld claims, so an admin will close your account. A claim you dispute doesn’t count once your work is back.`
              : `You have ${claim.count === 1 ? "one upheld claim" : "two upheld claims"}. An account with three is closed.`}
          </p>
        </>
      ) : step === "open" ? (
        again
      ) : (
        <p className="mt-4 text-ui text-ink">
          {step === "asked"
            ? "Staff will look at it again and send you a message when they decide."
            : "Staff looked again and decided it stays down. That’s final."}
        </p>
      )}
    </section>
  );
}

function Contested({ claim, kind }: { claim: Claim; kind: string }) {
  return (
    <p className="mt-4 text-ui text-ink">
      {claim.state === "disputed" && claim.until ? (
        <>
          You disputed the claim. This {kind} comes back on{" "}
          <strong className="font-semibold">
            <When at={claim.until} day />
          </strong>{" "}
          unless {claim.claimant} shows us before then that they’ve gone to
          court.
        </>
      ) : claim.state === "court" ? (
        `${claim.claimant} says they’ve gone to court. Staff are checking it, and we’ll write to you.`
      ) : (
        `${claim.claimant} has gone to court, so this ${kind} stays down until that’s decided.`
      )}
    </p>
  );
}

function AskAgain({
  at,
  claimed,
  kind,
  waiting,
}: {
  at: string;
  claimed: boolean;
  kind: string;
  waiting?: boolean;
}) {
  const router = useRouter();
  const unfinished = useMaybeOwner()?.waiting || waiting;
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState("");

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!note.trim()) return setTrouble("Say what you changed.");
    setSending(true);
    const { error } = await ask<void>("POST", at, { body: { note } });
    setSending(false);
    if (error) return setTrouble(error);
    router.refresh();
  }

  if (!writing)
    return (
      <div className={claimed ? "mt-1" : "mt-4"}>
        <p className="text-ui text-ink">
          {unfinished
            ? `${unfinished === "page" ? "Update the page" : "Publish your changes"}, then ask staff to look again.`
            : `Fix your ${kind}, then ask staff to look again. You can ask once.`}
        </p>
        <Button
          className="mt-3"
          disabled={Boolean(unfinished)}
          onClick={() => setWriting(true)}
          size="compact"
        >
          Ask staff to look again
        </Button>
      </div>
    );
  return (
    <form className="mt-4 grid gap-3" onSubmit={send}>
      <Field
        hint="You can only ask once."
        label="What did you change?"
        trouble={trouble}
      >
        <Textarea
          autoFocus
          maxLength={1000}
          onChange={(event) => {
            setNote(event.target.value);
            setTrouble("");
          }}
          rows={3}
          value={note}
        />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        <Button
          loading={sending}
          size="compact"
          type="submit"
          variant="primary"
        >
          Ask staff
        </Button>
        <Button
          onClick={() => setWriting(false)}
          size="compact"
          variant="ghost"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
