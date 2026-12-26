"use client";

import { Download } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import type {
  AccountSecurity,
  BackupCodes,
  TwoStepSetupAnswer,
} from "@/lib/api/shapes/account";
import { useAuth } from "@/lib/auth";
import { CodeField, codeReady } from "./CodeField";
import { Said, useWait } from "./fields";
import { ask, type Trouble } from "./request";
import { RowAction, SettingsRow } from "./SettingsRow";

type Step =
  | { at: "scan"; setup: TwoStepSetupAnswer }
  | { at: "codes"; codes: string[] }
  | { at: "renew" }
  | { at: "off" }
  | null;

const spaced = (key: string) => key.match(/.{1,4}/g)?.join(" ") ?? key;

export function TwoStepRow({
  handle,
  onChanged,
  security,
  staff,
  verified,
}: {
  handle: string;
  onChanged: () => Promise<unknown>;
  security?: AccountSecurity;
  staff: boolean;
  verified: boolean;
}) {
  const { refresh } = useAuth();
  const [step, setStep] = useState<Step>(null);
  const [starting, setStarting] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const on = security?.twoStep ?? false;

  async function start() {
    setStarting(true);
    const answer = await ask<TwoStepSetupAnswer>(
      "POST",
      "/v1/account/two-step",
    );
    setStarting(false);
    setTrouble(answer.trouble);
    if (!answer.trouble) setStep({ at: "scan", setup: answer.data });
  }

  async function settled(next: Step) {
    setStep(next);
    await Promise.all([refresh(), onChanged()]);
  }

  return (
    <>
      <SettingsRow
        action={
          !security || !verified ? null : on ? (
            <>
              <RowAction
                about="Two-step sign-in"
                onClick={() => setStep({ at: "renew" })}
              >
                New codes
              </RowAction>
              <RowAction
                about="Two-step sign-in"
                onClick={() => setStep({ at: "off" })}
              >
                Turn off
              </RowAction>
            </>
          ) : (
            <RowAction
              about="Two-step sign-in"
              loading={starting}
              onClick={() => void start()}
            >
              Turn on
            </RowAction>
          )
        }
        label="Two-step"
        note={
          on
            ? `${security?.codesLeft} backup ${security?.codesLeft === 1 ? "code" : "codes"} left.`
            : verified
              ? `Asks for a code from your phone when you sign in.${staff ? " Staff pages need it." : ""}`
              : "Verify your email to turn this on."
        }
        open={Boolean(step)}
        value={security ? (on ? "On" : "Off") : null}
      >
        {step?.at === "scan" ? (
          <Scan
            onCancel={() => setStep(null)}
            onCodes={(codes) => settled({ at: "codes", codes })}
            setup={step.setup}
          />
        ) : step?.at === "codes" ? (
          <Codes
            codes={step.codes}
            handle={handle}
            onDone={() => setStep(null)}
          />
        ) : step?.at === "renew" ? (
          <CodeCheck
            action="Make new codes"
            line="Your old backup codes stop working."
            onCancel={() => setStep(null)}
            onCode={(code) =>
              ask<BackupCodes>("POST", "/v1/account/two-step/codes", { code })
            }
            onDone={(made) => settled({ at: "codes", codes: made.codes })}
          />
        ) : step?.at === "off" ? (
          <CodeCheck
            action="Turn off"
            line={
              staff
                ? "Staff pages stay closed until you turn it on again."
                : "Signing in will only need your password or Discord."
            }
            onCancel={() => setStep(null)}
            onCode={(code) => ask("DELETE", "/v1/account/two-step", { code })}
            onDone={() => settled(null)}
            stop
          />
        ) : null}
      </SettingsRow>
      <Said trouble={trouble} wait={0} />
    </>
  );
}

function Scan({
  onCancel,
  onCodes,
  setup,
}: {
  onCancel: () => void;
  onCodes: (codes: string[]) => void;
  setup: TwoStepSetupAnswer;
}) {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-5">
        <svg
          aria-label="QR code for your authenticator app"
          className="size-44 shrink-0 rounded-art bg-white p-3 text-black"
          role="img"
          shapeRendering="crispEdges"
          viewBox={`0 0 ${setup.qrSize} ${setup.qrSize}`}
        >
          <path d={setup.qrPath} fill="currentColor" />
        </svg>
        <div className="min-w-0 flex-1 basis-44">
          <p className="text-ui text-ink">
            Scan this with an authenticator app, such as Google Authenticator or
            1Password.
          </p>
          <p className="mt-3 text-meta text-mute">Or type this key</p>
          <div className="flex items-center gap-1">
            <code className="font-mono text-meta wrap-break-word text-ink">
              {spaced(setup.key)}
            </code>
            <CopyButton label="Copy the key" text={setup.key} />
          </div>
        </div>
      </div>
      <CodeCheck
        action="Turn on"
        backup={false}
        onCancel={onCancel}
        onCode={(code) =>
          ask<BackupCodes>("PUT", "/v1/account/two-step", { code })
        }
        onDone={(made) => onCodes(made.codes)}
      />
    </div>
  );
}

function CodeCheck<T>({
  action,
  backup = true,
  line,
  onCancel,
  onCode,
  onDone,
  stop = false,
}: {
  action: string;
  backup?: boolean;
  line?: string;
  onCancel: () => void;
  onCode: (code: string) => ReturnType<typeof ask<T>>;
  onDone: (answer: T) => void;
  stop?: boolean;
}) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const answer = await onCode(code);
    setPending(false);
    if (answer.trouble) {
      setCode("");
      return setTrouble(answer.trouble);
    }
    onDone(answer.data);
  }

  return (
    <form className="grid max-w-80 gap-4" noValidate onSubmit={submit}>
      {line ? <p className="text-ui text-ink">{line}</p> : null}
      <CodeField
        backup={backup}
        onChange={(next) => {
          setCode(next);
          if (trouble?.field) setTrouble(undefined);
        }}
        trouble={trouble?.field === "code" ? trouble.error : undefined}
        value={code}
      />
      <Said trouble={trouble} wait={wait} />
      <div className="flex gap-2">
        <Button
          disabled={!codeReady(code) || wait > 0}
          loading={pending}
          type="submit"
          variant={stop ? "stop" : "primary"}
        >
          {action}
        </Button>
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Codes({
  codes,
  handle,
  onDone,
}: {
  codes: string[];
  handle: string;
  onDone: () => void;
}) {
  const text = `Illarin backup codes for @${handle}\nEach one works once.\n\n${codes.join("\n")}\n`;
  return (
    <div className="grid gap-4">
      <p className="text-ui text-ink">
        Two-step sign-in is on. Save these backup codes for when you don&rsquo;t
        have your phone. Each one works once, and they aren&rsquo;t shown again.
      </p>
      <ul className="grid list-none grid-cols-2 gap-x-6 gap-y-2 rounded-art bg-inset p-4 font-mono text-ui text-ink">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton label="Copy the codes" text={codes.join("\n")}>
          Copy
        </CopyButton>
        <Button
          render={
            <a
              download="illarin-backup-codes.txt"
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
            />
          }
        >
          <Download aria-hidden="true" />
          Download
        </Button>
        <Button onClick={onDone} variant="primary">
          I saved them
        </Button>
      </div>
    </div>
  );
}
