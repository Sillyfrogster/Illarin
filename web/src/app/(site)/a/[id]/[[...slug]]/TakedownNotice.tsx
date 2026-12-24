"use client";

import { ShieldOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import type { WorkDetail } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import { TYPE_LABELS } from "@/lib/work-types";

const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function TakedownNotice({
  work,
}: {
  work: Pick<WorkDetail, "id" | "isOwner" | "takedown" | "type">;
}) {
  const { takedown } = work;
  if (!takedown) return null;
  const { step } = takedown;
  const kind = TYPE_LABELS[work.type].toLowerCase();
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
        Illarin staff took this {kind} down
      </h2>
      <p className="mt-2 text-ui whitespace-pre-wrap [overflow-wrap:anywhere] text-ink">
        {takedown.reason}
      </p>
      <p className="mt-2 text-meta text-ink/75">
        {DAY.format(new Date(takedown.at))}.{" "}
        {work.isOwner
          ? "Only you and Illarin staff can open it."
          : "Only its creator and staff can open it."}
      </p>
      {!work.isOwner ? (
        <Button asChild className="mt-4" size="compact">
          <Link href={`/staff/removed?open=${work.id}`}>Open in staff</Link>
        </Button>
      ) : step === "open" ? (
        <AskAgain id={work.id} kind={kind} />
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

function AskAgain({ id, kind }: { id: string; kind: string }) {
  const router = useRouter();
  const waiting = useMaybeOwner()?.waiting;
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState("");

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!note.trim()) return setTrouble("Say what you changed.");
    setSending(true);
    const { error } = await ask<void>("POST", `/works/${id}/takedown/again`, {
      body: { note },
    });
    setSending(false);
    if (error) return setTrouble(error);
    router.refresh();
  }

  if (!writing)
    return (
      <div className="mt-4">
        <p className="text-ui text-ink">
          {waiting
            ? `${waiting === "page" ? "Update the page" : "Publish your changes"}, then ask staff to look again.`
            : `Fix your ${kind}, then ask staff to look again. You can ask once.`}
        </p>
        <Button
          className="mt-3"
          disabled={Boolean(waiting)}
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
