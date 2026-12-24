"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { HomeWork } from "@/lib/home-works";
import { Doorway } from "./Doorway";
import { Said, TALL, useWait } from "./fields";
import { ResendButton } from "./ResendButton";
import { ask, type Trouble } from "./request";
import { textLink } from "./SignIn";

export function ForgotPassword({ covers }: { covers: HomeWork[] }) {
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);

  async function send(email: string) {
    setTrouble(undefined);
    const answer = await ask("POST", "/v1/auth/password-reset", { email });
    setTrouble(answer.trouble);
    return !answer.trouble;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(
      new FormData(event.currentTarget).get("email") ?? "",
    ).trim();
    if (!email.includes("@"))
      return setTrouble({ error: "Enter your email.", field: "email" });
    setPending(true);
    if (await send(email)) setSentTo(email);
    setPending(false);
  }

  const back = (
    <p className="text-center text-ui">
      <Link className={textLink} href="/sign-in">
        Back to sign in
      </Link>
    </p>
  );

  if (sentTo)
    return (
      <Doorway
        covers={covers}
        line={`If an account uses ${sentTo}, a link is on its way. It works for an hour.`}
        title="Check your email"
      >
        <ResendButton
          className="justify-self-center"
          onSend={() => send(sentTo)}
        />
        <Said trouble={trouble} wait={wait} />
        {back}
      </Doorway>
    );

  return (
    <Doorway
      covers={covers}
      line="We'll email you a link to set a new one."
      mood={pending ? "carry" : "rest"}
      title="Reset your password"
    >
      <form className="grid gap-5" noValidate onSubmit={submit}>
        <Field
          htmlFor="reset-email"
          label="Email"
          trouble={trouble?.field === "email" ? trouble.error : undefined}
        >
          <Input
            autoCapitalize="none"
            autoComplete="email"
            className={TALL}
            id="reset-email"
            name="email"
            required
            spellCheck={false}
            type="email"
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
          Send the link
        </Button>
      </form>
      {back}
    </Doorway>
  );
}
