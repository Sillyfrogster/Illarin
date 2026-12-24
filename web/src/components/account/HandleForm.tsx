"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { Account } from "@/lib/api/shapes/account";
import { useAuth } from "@/lib/auth";
import { Said, useWait } from "./fields";
import { ask, type Trouble } from "./request";

export function HandleForm({ onDone }: { onDone: (changed: boolean) => void }) {
  const { account, refresh } = useAuth();
  const [handle, setHandle] = useState(account?.handle ?? "");
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (handle === account?.handle) return onDone(false);
    setPending(true);
    const answer = await ask<Account>("PATCH", "/v1/account/handle", {
      handle,
    });
    setTrouble(answer.trouble);
    if (!answer.trouble) {
      await refresh();
      onDone(true);
    }
    setPending(false);
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={submit}>
      <Field
        hint={`Links to @${account?.handle} stop working, and nobody can use it again.`}
        label="New handle"
        trouble={trouble?.field === "handle" ? trouble.error : undefined}
      >
        <InputGroup>
          <InputGroupAddon>@</InputGroupAddon>
          <InputGroupInput
            autoCapitalize="none"
            autoComplete="off"
            maxLength={32}
            name="handle"
            onChange={(event) =>
              setHandle(event.target.value.toLowerCase().replace(/\s/g, "."))
            }
            spellCheck={false}
            value={handle}
          />
        </InputGroup>
      </Field>
      <Said trouble={trouble} wait={wait} />
      <div className="flex gap-2">
        <Button
          disabled={handle.length < 3 || wait > 0}
          loading={pending}
          type="submit"
          variant="primary"
        >
          Change handle
        </Button>
        <Button onClick={() => onDone(false)} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
