"use client";

import { SiDiscord } from "@icons-pack/react-simple-icons";
import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { Account } from "@/lib/api/shapes/account";
import type { HomeWork } from "@/lib/home-works";
import { Doorway } from "./Doorway";
import {
  PASSWORD_HINT,
  PASSWORD_MINIMUM,
  PasswordInput,
  Said,
  TALL,
  useWait,
} from "./fields";
import { ask, type Trouble } from "./request";
import { OrEmail, textLink } from "./SignIn";

const PARTS = 4;

export function SignUp({
  covers,
  returnTo,
}: {
  covers: HomeWork[];
  returnTo?: string;
}) {
  const [pending, setPending] = useState(false);
  const [entered, setEntered] = useState(false);
  const [secret, setSecret] = useState(false);
  const [shown, setShown] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [typed, setTyped] = useState({ email: "", handle: "", password: "" });
  const [trouble, setTrouble] = useState<Trouble>();
  const terms = useRef<HTMLButtonElement>(null);
  const wait = useWait(trouble);
  const carry = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
  const of = (field: string) =>
    trouble?.field === field ? trouble.error : undefined;

  const done = [
    /^\S+@\S+\.\S+$/.test(typed.email),
    typed.handle.length > 2,
    typed.password.length >= PASSWORD_MINIMUM,
    agreed,
  ].filter(Boolean).length;

  function unread() {
    if (agreed) return false;
    setTrouble({
      error: "Agree to these before creating an account.",
      field: "terms",
    });
    terms.current?.focus();
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (unread()) return;
    setPending(true);
    setTrouble(undefined);
    const answer = await ask<Account>("POST", "/v1/auth/sign-up", {
      ...typed,
      adult: true,
    });
    setPending(false);
    if (answer.trouble) return setTrouble(answer.trouble);
    setEntered(true);
    window.location.assign(`/welcome${carry}`);
  }

  const type = (part: Partial<typeof typed>) =>
    setTyped((now) => ({ ...now, ...part }));

  return (
    <Doorway
      covers={covers}
      full={entered ? 1 : done / PARTS}
      mood={entered || pending ? "carry" : secret && !shown ? "shut" : "rest"}
      title="Create an account"
    >
      <div className="grid gap-1.5">
        <CheckboxRow
          aria-describedby={of("terms") ? "terms-trouble" : undefined}
          aria-invalid={Boolean(of("terms")) || undefined}
          checked={agreed}
          label={
            <>
              I&rsquo;m 18 or older and agree to the{" "}
              <Link className={textLink} href="/legal/terms" target="_blank">
                Terms
              </Link>{" "}
              and{" "}
              <Link className={textLink} href="/legal/privacy" target="_blank">
                Privacy Policy
              </Link>
            </>
          }
          name="terms"
          onCheckedChange={(on) => {
            setAgreed(on);
            if (of("terms")) setTrouble(undefined);
          }}
          ref={terms}
          required
        />
        {of("terms") ? (
          <p
            className="pl-6.5 text-meta text-stop"
            id="terms-trouble"
            role="alert"
          >
            {of("terms")}
          </p>
        ) : null}
      </div>
      <Button
        render={
          <a
            href={`/api/v1/auth/discord?adult=true${carry.replace("?", "&")}`}
            onClick={(event) => {
              if (unread()) event.preventDefault();
            }}
          />
        }
        className={TALL}
      >
        <SiDiscord aria-hidden="true" color="default" title="" />
        Continue with Discord
      </Button>
      <OrEmail />
      <form className="grid gap-5" noValidate onSubmit={submit}>
        <Field htmlFor="account-email" label="Email" trouble={of("email")}>
          <Input
            autoCapitalize="none"
            autoComplete="email"
            className={TALL}
            id="account-email"
            name="email"
            onChange={(event) => type({ email: event.target.value })}
            required
            spellCheck={false}
            type="email"
            value={typed.email}
          />
        </Field>
        <Field
          hint={
            typed.handle
              ? `Your page will be illarin.com/@${typed.handle}`
              : "Your page's address. Lowercase letters, numbers, dots and underscores."
          }
          htmlFor="account-handle"
          label="Handle"
          trouble={of("handle")}
        >
          <InputGroup className={TALL}>
            <InputGroupAddon>@</InputGroupAddon>
            <InputGroupInput
              autoCapitalize="none"
              autoComplete="off"
              id="account-handle"
              maxLength={32}
              name="handle"
              onChange={(event) =>
                type({
                  handle: event.target.value.toLowerCase().replace(/\s/g, "."),
                })
              }
              required
              spellCheck={false}
              value={typed.handle}
            />
          </InputGroup>
        </Field>
        <Field
          hint={of("password") ? undefined : PASSWORD_HINT}
          htmlFor="account-password"
          label="Password"
          trouble={of("password")}
        >
          <PasswordInput
            autoComplete="new-password"
            className={TALL}
            id="account-password"
            name="password"
            onBlur={() => setSecret(false)}
            onChange={(event) => type({ password: event.target.value })}
            onFocus={() => setSecret(true)}
            onShown={setShown}
            required
            value={typed.password}
          />
        </Field>
        <Said trouble={trouble} wait={wait} />
        <Button
          className={TALL}
          disabled={wait}
          loading={pending || entered}
          type="submit"
          variant="primary"
        >
          Create account
        </Button>
      </form>
      <p className="text-center text-ui text-mute">
        Already have one?{" "}
        <Link className={textLink} href={`/sign-in${carry}`}>
          Sign in
        </Link>
      </p>
    </Doorway>
  );
}
