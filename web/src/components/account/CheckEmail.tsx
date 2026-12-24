"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Account } from "@/lib/api/shapes/account";
import { useAuth } from "@/lib/auth";
import { Said, TALL, useWait } from "./fields";
import { ResendButton } from "./ResendButton";
import { ask, type Trouble } from "./request";

export function CheckEmail() {
  const { account, setAccount } = useAuth();
  const [changing, setChanging] = useState(false);
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);
  const missing = !account?.email;

  async function send(email: string) {
    setTrouble(undefined);
    const answer = await ask<Account>("PATCH", "/v1/account/email", { email });
    if (answer.trouble) {
      setTrouble(answer.trouble);
      return false;
    }
    setAccount(answer.data);
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setPending(true);
    if (await send(email)) setChanging(false);
    setPending(false);
  }

  if (changing || missing)
    return (
      <form className="grid gap-4" noValidate onSubmit={submit}>
        <Field
          htmlFor="right-email"
          label="Email"
          trouble={trouble?.field === "email" ? trouble.error : undefined}
        >
          <Input
            autoCapitalize="none"
            autoComplete="email"
            autoFocus={changing}
            className={TALL}
            id="right-email"
            name="email"
            required
            spellCheck={false}
            type="email"
          />
        </Field>
        <Said trouble={trouble} wait={wait} />
        <div className="flex flex-wrap gap-2">
          <Button
            className={`${TALL} flex-1`}
            loading={pending}
            type="submit"
            variant="primary"
          >
            Send the link
          </Button>
          {missing ? null : (
            <Button
              className={TALL}
              onClick={() => setChanging(false)}
              variant="ghost"
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
    );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap justify-center gap-2">
        <ResendButton onSend={() => send(account?.email ?? "")} />
        <Button onClick={() => setChanging(true)} variant="ghost">
          Wrong address?
        </Button>
      </div>
      <Said trouble={trouble} wait={wait} />
    </div>
  );
}
