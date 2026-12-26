"use client";

import { SiDiscord } from "@icons-pack/react-simple-icons";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import type { Mood } from "@/components/brand/Butterfly";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Account, SignInAnswer } from "@/lib/api/shapes/account";
import { CONTACT_EMAIL } from "@/lib/contact";
import type { HomeWork } from "@/lib/home-works";
import { type SignInReason, signInTitle } from "@/lib/sign-in";
import { CodeField } from "./CodeField";
import { Doorway } from "./Doorway";
import { PasswordInput, Said, TALL, useWait } from "./fields";
import { ask, type Trouble } from "./request";

export const textLink =
  "font-medium text-accent underline-offset-4 hover:underline";

export function OrEmail() {
  return (
    <p className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-meta text-mute">
      <span aria-hidden="true" className="h-px bg-rule/60" />
      or
      <span aria-hidden="true" className="h-px bg-rule/60" />
    </p>
  );
}

export function SignIn({
  closed,
  code,
  covers,
  discordTrouble,
  reason,
  returnTo,
}: {
  closed: boolean;
  code: boolean;
  covers: HomeWork[];
  discordTrouble?: string;
  reason?: SignInReason;
  returnTo?: string;
}) {
  const [step, setStep] = useState<"password" | "code">(
    code ? "code" : "password",
  );
  const [pending, setPending] = useState(false);
  const [entered, setEntered] = useState(false);
  const [secret, setSecret] = useState(false);
  const [shown, setShown] = useState(false);
  const [digits, setDigits] = useState("");
  const [trouble, setTrouble] = useState<Trouble | undefined>(
    discordTrouble ? { error: discordTrouble } : undefined,
  );
  const wait = useWait(trouble);
  const carry = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";

  function enter() {
    setEntered(true);
    window.location.assign(returnTo ?? "/browse");
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setTrouble(undefined);
    const answer = await ask<SignInAnswer>("POST", "/v1/auth/sign-in", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    setPending(false);
    if (answer.trouble) return setTrouble(answer.trouble);
    if (answer.data.secondStep) return setStep("code");
    enter();
  }

  async function submitCode(typed: string) {
    if (pending || wait) return;
    setPending(true);
    setTrouble(undefined);
    const answer = await ask<Account>("POST", "/v1/auth/second-step", {
      code: typed,
    });
    setPending(false);
    if (!answer.trouble) return enter();
    setDigits("");
    setTrouble(answer.trouble);
    if (answer.trouble.error?.includes("Sign in again")) setStep("password");
  }

  const mood: Mood =
    entered || pending ? "carry" : secret && !shown ? "shut" : "rest";

  if (step === "code")
    return (
      <Doorway
        covers={covers}
        full={entered ? 1 : digits.length / 6}
        mood={entered || pending ? "carry" : "rest"}
        title="Enter your code"
      >
        <form
          className="grid gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submitCode(digits);
          }}
        >
          <CodeField
            autoFocus
            label="From your authenticator app"
            onChange={setDigits}
            onFull={(full) => void submitCode(full)}
            trouble={trouble?.field === "code" ? trouble.error : undefined}
            value={digits}
          />
          <Said trouble={trouble} wait={wait} />
          <Button
            className={TALL}
            disabled={!digits || wait > 0}
            loading={pending || entered}
            type="submit"
            variant="primary"
          >
            Sign in
          </Button>
        </form>
        <p className="text-center text-meta text-balance text-mute">
          Lost your phone and your backup codes? Write to{" "}
          <a
            className="text-ink underline underline-offset-4"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <Button
          className="justify-self-center"
          onClick={() => {
            setStep("password");
            setTrouble(undefined);
            setDigits("");
          }}
          variant="ghost"
        >
          Use another account
        </Button>
      </Doorway>
    );

  return (
    <Doorway
      covers={covers}
      line={
        closed
          ? "Your account will be deleted in 30 days. Sign in before then to keep it."
          : undefined
      }
      mood={mood}
      title={closed ? "You're signed out" : signInTitle(reason, returnTo)}
    >
      <Button
        render={<a href={`/api/v1/auth/discord${carry}`} />}
        className={TALL}
      >
        <SiDiscord aria-hidden="true" color="default" title="" />
        Continue with Discord
      </Button>
      <OrEmail />
      <form className="grid gap-5" noValidate onSubmit={submitPassword}>
        <Field htmlFor="account-email" label="Email">
          <Input
            autoCapitalize="none"
            autoComplete="username"
            className={TALL}
            id="account-email"
            name="email"
            required
            spellCheck={false}
            type="email"
          />
        </Field>
        <Field
          htmlFor="account-password"
          label="Password"
          trailing={
            <Link
              className={`${textLink} text-meta`}
              href={`/forgot-password${carry}`}
            >
              Forgot it?
            </Link>
          }
        >
          <PasswordInput
            autoComplete="current-password"
            className={TALL}
            id="account-password"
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
          loading={pending || entered}
          type="submit"
          variant="primary"
        >
          Sign in
        </Button>
      </form>
      <p className="text-center text-ui text-mute">
        New here?{" "}
        <Link className={textLink} href={`/sign-up${carry}`}>
          Create an account
        </Link>
      </p>
      <Legal />
    </Doorway>
  );
}

function Legal() {
  return (
    <p className="text-center text-meta text-balance text-mute">
      By signing in, you agree to the{" "}
      <Link className="underline underline-offset-4" href="/legal/terms">
        Terms
      </Link>{" "}
      and{" "}
      <Link className="underline underline-offset-4" href="/legal/privacy">
        Privacy Policy
      </Link>
      .
    </p>
  );
}
