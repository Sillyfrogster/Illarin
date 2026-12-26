"use client";

import { SiDiscord } from "@icons-pack/react-simple-icons";
import { BadgeCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Account, AccountSecurity } from "@/lib/api/shapes/account";
import { useAuth } from "@/lib/auth";
import { PASSWORD_HINT, PasswordInput, Said, useWait } from "./fields";
import { HandleForm } from "./HandleForm";
import { ResendButton } from "./ResendButton";
import { ask, type Trouble } from "./request";
import { RowAction, SettingsRow } from "./SettingsRow";

export function AccountRows({
  account,
  onChanged,
  security,
}: {
  account: Account;
  onChanged: () => Promise<unknown>;
  security?: AccountSecurity;
}) {
  const { setAccount } = useAuth();
  const [opened, setOpened] = useState<"handle" | "email" | null>(null);
  const [said, setSaid] = useState("");

  function toggle(row: typeof opened, message = "") {
    setSaid(message);
    setOpened(row);
  }

  return (
    <>
      <SettingsRow
        action={
          <RowAction about="Handle" onClick={() => toggle("handle")}>
            Change
          </RowAction>
        }
        label="Handle"
        open={opened === "handle"}
        value={`@${account.handle}`}
      >
        <HandleForm
          onDone={(changed) => toggle(null, changed ? "Handle changed." : "")}
        />
      </SettingsRow>
      <SettingsRow
        action={
          <RowAction about="Email" onClick={() => toggle("email")}>
            {account.email ? "Change" : "Add"}
          </RowAction>
        }
        label="Email"
        note={
          <EmailNote
            account={account}
            onSaid={setSaid}
            pending={security?.pendingEmail}
          />
        }
        open={opened === "email"}
        value={
          account.email ? (
            <>
              {account.email}
              {account.emailVerified ? (
                <BadgeCheck
                  aria-label="Verified"
                  className="size-4.5 text-accent"
                  role="img"
                />
              ) : null}
            </>
          ) : (
            "None"
          )
        }
      >
        <EmailForm
          account={account}
          onDone={async (changed, email) => {
            if (changed) setAccount(changed);
            await onChanged();
            toggle(null, email ? `We sent a link to ${email}.` : "");
          }}
        />
      </SettingsRow>
      <Outcome>{said}</Outcome>
    </>
  );
}

function Outcome({ children }: { children: string }) {
  return (
    <p aria-live="polite" className="text-ui text-ink empty:hidden sm:pl-42">
      {children}
    </p>
  );
}

export function WayInRows({
  account,
  onChanged,
}: {
  account: Account;
  onChanged: () => Promise<unknown>;
}) {
  const [opened, setOpened] = useState<"password" | "discord" | null>(null);
  const [said, setSaid] = useState("");

  function toggle(row: typeof opened, message = "") {
    setSaid(message);
    setOpened(row);
  }

  return (
    <>
      <SettingsRow
        action={
          account.hasPassword || account.emailVerified ? (
            <RowAction about="Password" onClick={() => toggle("password")}>
              {account.hasPassword ? "Change" : "Add"}
            </RowAction>
          ) : null
        }
        label="Password"
        note={
          account.hasPassword
            ? undefined
            : account.emailVerified
              ? "Add one to sign in without Discord."
              : "Verify your email to add one."
        }
        open={opened === "password"}
        value={
          account.hasPassword ? (
            <>
              <span aria-hidden="true">••••••••••</span>
              <span className="sr-only">Set</span>
            </>
          ) : (
            "None"
          )
        }
      >
        <PasswordForm
          hasPassword={account.hasPassword}
          onDone={async (changed) => {
            if (changed) await onChanged();
            const message = account.hasPassword
              ? "Password changed. Other devices were signed out."
              : "Password added.";
            toggle(null, changed ? message : "");
          }}
        />
      </SettingsRow>
      <DiscordRow
        account={account}
        onClose={(message) => toggle(null, message)}
        onOpen={() => toggle("discord")}
        open={opened === "discord"}
      />
      <Outcome>{said}</Outcome>
    </>
  );
}

function EmailNote({
  account,
  onSaid,
  pending,
}: {
  account: Account;
  onSaid: (message: string) => void;
  pending?: string;
}) {
  if (!account.email) return "You need one to publish or link an app.";
  const waiting = pending || (account.emailVerified ? "" : account.email);
  if (!waiting) return null;
  return (
    <div className="grid justify-items-start gap-2 text-ui text-ink">
      {account.emailVerified
        ? `Changes to ${waiting} once you open the link we sent there.`
        : "Open the link we sent to publish or link an app."}
      <ResendButton
        onSend={async () => {
          const answer = await ask("PATCH", "/v1/account/email", {
            email: waiting,
          });
          onSaid(answer.trouble?.error ?? "");
          return !answer.trouble;
        }}
      />
    </div>
  );
}

function FormButtons({
  children,
  disabled,
  onCancel,
  pending,
  variant = "primary",
}: {
  children: string;
  disabled?: boolean;
  onCancel: () => void;
  pending: boolean;
  variant?: "primary" | "stop";
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        disabled={disabled}
        loading={pending}
        type="submit"
        variant={variant}
      >
        {children}
      </Button>
      <Button onClick={onCancel} variant="ghost">
        Cancel
      </Button>
    </div>
  );
}

function EmailForm({
  account,
  onDone,
}: {
  account: Account;
  onDone: (changed?: Account, email?: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);
  const guarded = account.emailVerified && account.hasPassword;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    const answer = await ask<Account>("PATCH", "/v1/account/email", {
      email,
      ...(guarded ? { password: String(form.get("current") ?? "") } : {}),
    });
    setPending(false);
    setTrouble(answer.trouble);
    if (!answer.trouble) onDone(answer.data, email);
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={submit}>
      <Field
        hint={
          account.emailVerified
            ? "Your old email keeps working until you open the link we send."
            : undefined
        }
        label="New email"
        trouble={trouble?.field === "email" ? trouble.error : undefined}
      >
        <Input
          autoCapitalize="none"
          autoComplete="email"
          name="email"
          required
          spellCheck={false}
          type="email"
        />
      </Field>
      {guarded ? (
        <Field
          label="Current password"
          trouble={trouble?.field === "current" ? trouble.error : undefined}
        >
          <PasswordInput autoComplete="current-password" name="current" />
        </Field>
      ) : null}
      <Said trouble={trouble} wait={wait} />
      <FormButtons
        disabled={wait > 0}
        onCancel={() => onDone()}
        pending={pending}
      >
        Send the link
      </FormButtons>
    </form>
  );
}

function PasswordForm({
  hasPassword,
  onDone,
}: {
  hasPassword: boolean;
  onDone: (changed: boolean) => void;
}) {
  const { refresh } = useAuth();
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    const answer = await ask("PUT", "/v1/account/password", {
      ...(hasPassword ? { current: String(form.get("current") ?? "") } : {}),
      password: String(form.get("password") ?? ""),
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
      {hasPassword ? (
        <Field
          label="Current password"
          trouble={trouble?.field === "current" ? trouble.error : undefined}
        >
          <PasswordInput autoComplete="current-password" name="current" />
        </Field>
      ) : null}
      <Field
        hint={trouble?.field === "password" ? undefined : PASSWORD_HINT}
        label="New password"
        trouble={trouble?.field === "password" ? trouble.error : undefined}
      >
        <PasswordInput autoComplete="new-password" name="password" />
      </Field>
      <Said trouble={trouble} wait={wait} />
      <FormButtons
        disabled={wait > 0}
        onCancel={() => onDone(false)}
        pending={pending}
      >
        {hasPassword ? "Change password" : "Add password"}
      </FormButtons>
    </form>
  );
}

function DiscordRow({
  account,
  onClose,
  onOpen,
  open,
}: {
  account: Account;
  onClose: (message?: string) => void;
  onOpen: () => void;
  open: boolean;
}) {
  const { refresh } = useAuth();
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);
  const onlyWayIn = !account.hasPassword || !account.emailVerified;

  if (!account.discordLinked)
    return (
      <SettingsRow
        action={
          <Button
            render={
              <a
                aria-label="Connect Discord"
                href="/api/v1/auth/discord?intent=attach&returnTo=/settings"
              />
            }
            className="text-ink"
            variant="ghost"
          >
            Connect
          </Button>
        }
        label="Discord"
        value="Not connected"
      />
    );

  return (
    <SettingsRow
      action={
        onlyWayIn ? null : (
          <RowAction about="Discord" onClick={onOpen}>
            Disconnect
          </RowAction>
        )
      }
      label="Discord"
      note={onlyWayIn ? "Add a password before you disconnect it." : undefined}
      open={open && !onlyWayIn}
      value={
        <>
          <SiDiscord
            aria-hidden="true"
            className="size-4.5"
            color="default"
            title=""
          />
          Connected
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          const answer = await ask("DELETE", "/v1/account/discord");
          setTrouble(answer.trouble);
          if (!answer.trouble) {
            await refresh();
            onClose("Discord disconnected.");
          }
          setPending(false);
        }}
      >
        <p className="text-ui text-ink">
          You&rsquo;ll sign in with your email and password instead.
        </p>
        <Said trouble={trouble} wait={wait} />
        <FormButtons
          onCancel={() => onClose()}
          pending={pending}
          variant="stop"
        >
          Disconnect
        </FormButtons>
      </form>
    </SettingsRow>
  );
}
