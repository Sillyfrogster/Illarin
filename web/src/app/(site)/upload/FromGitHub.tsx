"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InputCopy } from "@/components/ui/input-copy";
import {
  NO_RELEASE_CHOICE,
  type ReleaseChoice,
  ReleaseChoiceFields,
  releaseChoiceBody,
} from "@/components/work/ReleaseChoiceFields";
import { FIELD } from "@/components/work-page/Customize";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { workHref } from "@/lib/work-url";

const said = (error: unknown) => {
  const { error: words } = (error ?? {}) as { error?: unknown };
  return typeof words === "string"
    ? words
    : "Illarin could not reach that repository. Try again.";
};

// an extension can come from a repository's latest release, once a file in it shows whose it is
export function FromGitHub({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const [choice, setChoice] = useState<ReleaseChoice>(NO_RELEASE_CHOICE);
  const [proof, setProof] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function go() {
    setBusy(true);
    setMessage("");
    const answer = proof
      ? await api<{ id: string; name: string }>("POST", "/v1/github-starts", {
          body: releaseChoiceBody(choice),
        })
      : await api<{ proof: string }>("POST", "/v1/github-starts/proof", {
          body: { repository: choice.repository },
        });
    if (!answer.data) {
      setBusy(false);
      return setMessage(said(answer.error));
    }
    if ("id" in answer.data) {
      const { id, name } = answer.data;
      return router.push(`${workHref(id, name)}?edit`);
    }
    setProof(answer.data.proof);
    setBusy(false);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void go().catch(() => {
          setBusy(false);
          setMessage(said(null));
        });
      }}
    >
      <div className="grid items-end gap-x-16 gap-y-7 lg:grid-cols-2">
        <div>
          <h1 className="text-hero font-semibold tracking-[-0.035em] text-balance text-ink">
            Extension on GitHub
          </h1>
          <p className="mt-3 text-lede text-ink/80">
            Its latest release becomes your draft.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 lg:pb-1.5">
          <input
            aria-label="Repository address"
            // biome-ignore lint/a11y/noAutofocus: The field appears because its button was just pressed.
            autoFocus
            className={cn(FIELD, "h-12 min-w-0 flex-1 basis-64 text-article")}
            onChange={(event) => {
              setChoice({ ...choice, repository: event.target.value });
              setProof("");
            }}
            placeholder="https://github.com/you/your-extension"
            required
            type="url"
            value={choice.repository}
          />
          {proof ? null : (
            <Button
              className="h-12 px-7"
              loading={busy}
              type="submit"
              variant="primary"
            >
              Continue
            </Button>
          )}
          <Button
            className="h-12 px-5"
            disabled={busy}
            onClick={onBack}
            variant="ghost"
          >
            Cancel
          </Button>
        </div>
      </div>
      {message ? (
        <p className="mt-6 text-ui text-stop" role="alert">
          {message}
        </p>
      ) : null}
      {proof ? (
        <div className="mt-10 grid gap-x-16 gap-y-8 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            <p className="text-ui text-ink">
              To show the repository is yours, add a file named{" "}
              <code className="font-mono text-meta text-accent">
                .illarin-proof
              </code>{" "}
              to it with this inside:
            </p>
            <InputCopy value={proof} />
            <Button
              className="mt-2 h-12 justify-self-start px-7"
              loading={busy}
              type="submit"
              variant="primary"
            >
              I added it, import the release
            </Button>
          </div>
          <ReleaseChoiceFields choice={choice} onChange={setChoice} />
        </div>
      ) : (
        <p className="mt-12 min-h-10 text-ui text-mute">
          Illarin checks every hour and publishes later releases for you.
        </p>
      )}
    </form>
  );
}
