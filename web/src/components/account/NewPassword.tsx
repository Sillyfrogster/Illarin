"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useAuth } from "@/lib/auth";
import type { HomeWork } from "@/lib/home-works";
import { Doorway } from "./Doorway";
import { PASSWORD_HINT, PasswordInput, Said, TALL, useWait } from "./fields";
import { ask, type Trouble } from "./request";

export function NewPassword({
  covers,
  token,
}: {
  covers: HomeWork[];
  token?: string;
}) {
  const { refresh } = useAuth();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [secret, setSecret] = useState(false);
  const [shown, setShown] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(
      new FormData(event.currentTarget).get("password") ?? "",
    );
    setPending(true);
    const answer = await ask("POST", "/v1/auth/password-reset/complete", {
      password,
      token,
    });
    setPending(false);
    setTrouble(answer.trouble);
    if (answer.trouble) return;
    setSaved(true);
    await refresh();
  }

  if (saved)
    return (
      <Doorway
        covers={covers}
        line="Every device was signed out."
        title="Password changed"
      >
        <Button
          render={<Link href="/sign-in" />}
          className={TALL}
          variant="primary"
        >
          Sign in
        </Button>
      </Doorway>
    );

  const spent = trouble?.error?.startsWith("This link");
  if (!token || spent)
    return (
      <Doorway
        bare
        covers={covers}
        line={spent ? trouble?.error : "Part of its address is missing."}
        mood="shut"
        title="This link doesn't work"
      >
        <Button
          render={<Link href="/forgot-password" />}
          className={TALL}
          variant="primary"
        >
          Get a new link
        </Button>
      </Doorway>
    );

  return (
    <Doorway
      covers={covers}
      mood={pending ? "carry" : secret && !shown ? "shut" : "rest"}
      title="Choose a new password"
    >
      <form className="grid gap-5" noValidate onSubmit={submit}>
        <Field
          hint={trouble?.field === "password" ? undefined : PASSWORD_HINT}
          htmlFor="new-password"
          label="New password"
          trouble={trouble?.field === "password" ? trouble.error : undefined}
        >
          <PasswordInput
            autoComplete="new-password"
            className={TALL}
            id="new-password"
            name="password"
            onBlur={() => setSecret(false)}
            onFocus={() => setSecret(true)}
            onShown={setShown}
            required
          />
        </Field>
        <Said trouble={trouble} wait={wait} />
        <Button
          className={TALL}
          disabled={wait > 0}
          loading={pending}
          type="submit"
          variant="primary"
        >
          Change password
        </Button>
      </form>
    </Doorway>
  );
}
