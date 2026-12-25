"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { type SharedFile, sendErased, type Takedown } from "@/lib/api/staff";

export const whereShared = ({ kind, name, owner }: SharedFile) =>
  kind === "profile"
    ? `The profile of @${name}`
    : kind === "post"
      ? `The blog post “${name}”`
      : `${name}, by ${owner || "someone who left"}`;

// typing the name stands in for Undo, because an erased work can't come back
export function Erase({
  onCancel,
  onErased,
  shared,
  work,
}: {
  onCancel: () => void;
  onErased: () => void;
  shared: SharedFile[];
  work: Takedown["work"];
}) {
  const client = useQueryClient();
  const [typed, setTyped] = useState("");
  const [why, setWhy] = useState("");
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = typed.trim() === work.name.trim() && Boolean(why.trim());
  async function erase(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setTrouble("");
    const answer = await sendErased(work.id, typed, why.trim());
    setBusy(false);
    if (answer.error) return setTrouble(answer.error);
    toast.success(`${work.name} is erased.`);
    onErased();
    await client.invalidateQueries({ queryKey: ["staff"] });
  }
  return (
    <form className="grid gap-4" onSubmit={erase}>
      <p className="text-ui leading-relaxed text-ink">
        Every version and picture is deleted, and the same files can’t be
        uploaded again. Nobody can bring it back.
      </p>
      {shared.length ? (
        <div className="rounded-control px-3 py-2.5 text-ui" data-tone="rose">
          <p className="font-medium">
            These use the same file and lose it too:
          </p>
          <ul className="m-0 mt-1 grid list-none gap-0.5 p-0">
            {shared.map((one) => (
              <li key={`${one.kind} ${one.id}`}>{whereShared(one)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Field label={`What ${work.creator || "the creator"} will read`}>
        <Textarea
          autoFocus
          maxLength={500}
          onChange={(event) => setWhy(event.target.value)}
          rows={2}
          value={why}
        />
      </Field>
      <Field label={`Type “${work.name}”`} trouble={trouble}>
        <Input
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
          value={typed}
        />
      </Field>
      <div className="flex gap-2">
        <Button disabled={!ready || busy} type="submit" variant="stop">
          Erase for good
        </Button>
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
