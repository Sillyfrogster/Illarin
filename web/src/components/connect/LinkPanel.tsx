"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ask, type Trouble } from "@/components/account/request";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type {
  ConnectionRedirect,
  ManagedConnectedApp,
  PendingCodeConnection,
} from "@/lib/api/shapes/connect";
import { useAuth } from "@/lib/auth";
import { isSafeLoopbackRedirect } from "@/lib/connection-request";
import { type LinkableApp, linkableLabel } from "@/lib/linkable-apps";
import { signInHref } from "@/lib/sign-in";
import { type Choice, LinkDecision } from "./LinkDecision";
import { LinkSteps } from "./LinkSteps";
import { useNewLink } from "./use-new-link";

const CODE_LENGTH = 8;

type Framed = {
  children?: ReactNode;
  line?: ReactNode;
  title: string;
  waiting?: boolean;
};

type Stage =
  | { at: "steps" }
  | { at: "asked"; from: string; request: PendingCodeConnection }
  | { at: "waiting"; app: string }
  | { at: "refused"; app: string };

const dashed = (typed: string) => {
  const code = typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, CODE_LENGTH);
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
};

export function LinkPanel({
  apps,
  first,
  frame,
  hasCode = false,
  onLinked,
  request,
  returnTo,
}: {
  apps: LinkableApp[];
  first?: LinkableApp;
  frame: (framed: Framed) => ReactNode;
  hasCode?: boolean;
  onLinked: (app: ManagedConnectedApp) => void;
  request?: string;
  returnTo: string;
}) {
  const { account } = useAuth();
  const ready = Boolean(account?.emailVerified);
  const [app, setApp] = useState<LinkableApp>(first ?? apps[0] ?? "other");
  const [stage, setStage] = useState<Stage>({ at: "steps" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "read" | "link" | "refuse">("");
  const [trouble, setTrouble] = useState<Trouble>();
  const [showing, setShowing] = useState(false);
  const [opening, setOpening] = useState(Boolean(request));
  const expired = Boolean(request && trouble && stage.at === "steps");
  useNewLink(ready && (!request || expired), onLinked);

  const review = useCallback(async (from: string) => {
    setBusy("read");
    setTrouble(undefined);
    const answer = await ask<PendingCodeConnection>(
      "GET",
      `/v1/connect/${from}`,
    );
    setBusy("");
    setOpening(false);
    if (answer.trouble) return setTrouble(answer.trouble);
    setStage({ at: "asked", from, request: answer.data });
  }, []);

  useEffect(() => {
    if (ready && request)
      void review(`authorizations/${encodeURIComponent(request)}`);
  }, [ready, request, review]);

  async function decide(choice: Choice | null) {
    if (stage.at !== "asked" || busy) return;
    const { from, request: asked } = stage;
    setBusy(choice ? "link" : "refuse");
    setTrouble(undefined);
    const answer = await ask<Partial<ConnectionRedirect>>(
      "POST",
      `/v1/connect/${from}/${choice ? "approve" : "deny"}`,
      { approvalToken: asked.approvalToken, ...choice },
    );
    if (answer.trouble) {
      setBusy("");
      return setTrouble(answer.trouble);
    }
    const back = answer.data?.redirectUrl;
    if (back && isSafeLoopbackRedirect(back))
      return window.location.assign(back);
    setBusy("");
    setCode("");
    setStage({ at: choice ? "waiting" : "refused", app: asked.appName });
  }

  const named = app === "other" ? "your app" : linkableLabel(app);
  const title = hasCode || apps.length > 1 ? "Link an app" : `Link ${named}`;

  if (account === undefined || (opening && ready))
    return frame({ title: "Link an app", waiting: true });

  if (!account || !ready) {
    const back = encodeURIComponent(returnTo);
    return frame({
      children: (
        <div className="grid gap-2">
          <Button
            render={
              <Link
                href={
                  account
                    ? `/verify-email?returnTo=${back}`
                    : signInHref(returnTo, "link")
                }
              />
            }
            className="h-11"
            variant="primary"
          >
            {account ? "Verify your email" : "Sign in"}
          </Button>
          {account ? null : (
            <Button
              render={<Link href={`/sign-up?returnTo=${back}`} />}
              variant="ghost"
            >
              Create an account
            </Button>
          )}
        </div>
      ),
      line: account
        ? "Verify your email first, then link your app."
        : "Sign in first, and the app links to your account.",
      title,
    });
  }

  if (stage.at === "asked") {
    const { request: asked } = stage;
    return frame({
      children: (
        <LinkDecision
          asked={asked}
          busy={busy === "read" ? "" : busy}
          key={stage.from}
          onDecide={(choice) => void decide(choice)}
          trouble={trouble}
        />
      ),
      line: `${asked.name} will link to @${account.handle}.`,
      title: `Link ${asked.appName}?`,
    });
  }

  if (stage.at === "waiting")
    return frame({
      line: `Keep ${stage.app} open.`,
      title: `Finishing in ${stage.app}`,
      waiting: true,
    });

  if (stage.at === "refused")
    return frame({
      children: (
        <Button onClick={() => setStage({ at: "steps" })}>
          Link another app
        </Button>
      ),
      line: "It can't reach your account.",
      title: `${stage.app} wasn't linked`,
    });

  const field = (
    <Field
      label={
        hasCode ? "Code from your app" : <span className="sr-only">Code</span>
      }
      trouble={expired ? undefined : trouble?.error}
    >
      <Input
        autoCapitalize="characters"
        autoComplete="off"
        autoFocus={hasCode}
        className="h-14 text-center text-name-m tracking-[0.2em] tabular-nums indent-[0.2em] placeholder:tracking-[0.2em]"
        disabled={busy === "read"}
        name="code"
        onChange={(event) => {
          const next = dashed(event.target.value);
          setCode(next);
          setTrouble(undefined);
          if (next.length > CODE_LENGTH && next !== code)
            void review(`requests/${next}`);
        }}
        placeholder="XXXX-XXXX"
        spellCheck={false}
        value={code}
      />
    </Field>
  );
  const steps = (
    <LinkSteps
      app={app}
      apps={apps}
      code={hasCode ? undefined : field}
      onApp={setApp}
    />
  );
  return frame({
    children: hasCode ? (
      <>
        {field}
        {showing || expired ? (
          <div className="pt-2">{steps}</div>
        ) : (
          <Button
            className="justify-self-center"
            onClick={() => setShowing(true)}
            variant="ghost"
          >
            Where do I get a code?
          </Button>
        )}
      </>
    ) : (
      steps
    ),
    line: expired ? "Start linking again in your app." : undefined,
    title: expired ? "That took too long" : title,
  });
}
