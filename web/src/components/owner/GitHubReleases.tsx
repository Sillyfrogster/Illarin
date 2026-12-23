"use client";

import { ExternalLink, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InputCopy } from "@/components/ui/input-copy";
import {
  NO_RELEASE_CHOICE,
  type ReleaseChoice,
  ReleaseChoiceFields,
  releaseChoiceBody,
} from "@/components/work/ReleaseChoiceFields";
import { FIELD, Group } from "@/components/work-page/Customize";
import { api } from "@/lib/api/client";
import { cn, focusRing } from "@/lib/cn";

type ReleaseSource = {
  repository: string;
  attachment: string | null;
  includePrereleases: boolean;
  verified: boolean;
  proof?: string;
  lastError: string | null;
  imports: {
    id: number;
    tag: string;
    status: "queued" | "held" | "failed" | "published";
    failure: string | null;
    versionNumber: number | null;
  }[];
};

function failure(error: unknown): string {
  const detail = error as { error?: unknown } | null;
  return typeof detail?.error === "string"
    ? detail.error
    : "Illarin could not update GitHub releases. Try again.";
}

export function GitHubReleases({ workId }: { workId: string }) {
  const path = `/v1/works/${workId}/github-releases`;
  const [source, setSource] = useState<ReleaseSource | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<ReleaseChoice>(NO_RELEASE_CHOICE);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const result = await api<ReleaseSource | null>("GET", path, {
      cache: "no-store",
    });
    if (result.error) throw new Error(failure(result.error));
    setSource(result.data ?? null);
    setLoading(false);
  }, [path]);

  useEffect(() => {
    void refresh().catch((error) => {
      setLoading(false);
      setMessage(
        error instanceof Error
          ? error.message
          : "Illarin could not load GitHub releases.",
      );
    });
  }, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Illarin could not update GitHub releases.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function change(
    method: "PUT" | "POST" | "DELETE",
    suffix = "",
    body?: unknown,
  ) {
    const result = await api<ReleaseSource | undefined>(method, path + suffix, {
      body,
    });
    if (result.error) throw new Error(failure(result.error));
  }

  if (loading) return null;

  if (!source || editing)
    return (
      <Group name="GitHub releases">
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await change("PUT", "", releaseChoiceBody(choice));
              setEditing(false);
            });
          }}
        >
          <p className="text-ui text-mute">
            Each new release is published here as a new version.
          </p>
          <input
            aria-label="Repository address"
            className={FIELD}
            onChange={(event) =>
              setChoice({ ...choice, repository: event.target.value })
            }
            placeholder="https://github.com/you/your-extension"
            required
            type="url"
            value={choice.repository}
          />
          {choice.repository ? (
            <ReleaseChoiceFields choice={choice} onChange={setChoice} />
          ) : null}
          <Trouble message={message} />
          <div className="flex gap-2">
            <Button loading={busy} type="submit">
              Connect
            </Button>
            {source ? (
              <Button
                disabled={busy}
                onClick={() => setEditing(false)}
                variant="ghost"
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </Group>
    );

  return (
    <Group name="GitHub releases">
      <a
        className={cn(
          "flex w-fit max-w-full items-center gap-2 rounded-chip text-ui font-semibold text-ink hover:text-accent",
          focusRing,
        )}
        href={`https://github.com/${source.repository}`}
        rel="noreferrer"
        target="_blank"
      >
        <span className="wrap-anywhere">{source.repository}</span>
        <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
      </a>
      {source.verified ? (
        <>
          <p className="text-ui text-mute">
            {source.attachment ?? "Source archive"}
            {source.includePrereleases ? ", prereleases too" : ""}. Checked
            every hour.
          </p>
          <ul className="m-0 grid list-none gap-3 p-0 empty:hidden">
            {source.imports.slice(0, 4).map((one) => (
              <li
                className="flex items-start justify-between gap-3"
                key={one.id}
              >
                <span className="min-w-0 text-ui">
                  <span className="font-medium break-all text-ink">
                    {one.tag}
                  </span>
                  <span
                    className={cn(
                      "block text-meta",
                      one.status === "failed" ? "text-stop" : "text-mute",
                    )}
                  >
                    {one.failure ||
                      {
                        failed: "Could not be read",
                        held: "Waiting until you publish or discard your changes",
                        published: `Version ${one.versionNumber}`,
                        queued: "On its way",
                      }[one.status]}
                  </span>
                </span>
                {one.status === "failed" ? (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(() => change("POST", `/${one.id}/retry`))
                    }
                    size="compact"
                  >
                    Try again
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="text-ui text-mute">
            To show the repository is yours, add a file named{" "}
            <code className="font-mono text-meta text-ink">.illarin-proof</code>{" "}
            to it with this inside:
          </p>
          <InputCopy value={source.proof ?? ""} />
        </>
      )}
      <Trouble message={message || source.lastError || ""} />
      <div className="flex flex-wrap gap-2">
        {source.verified ? (
          <Button
            disabled={busy}
            onClick={() => void run(() => change("POST", "/check"))}
          >
            <RotateCw aria-hidden="true" /> Check now
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={() => void run(() => change("POST", "/verify"))}
          >
            I added it
          </Button>
        )}
        <Button
          disabled={busy}
          onClick={() => {
            setChoice({
              repository: `https://github.com/${source.repository}`,
              attachment: source.attachment ?? "",
              useAttachment: source.attachment !== null,
              includePrereleases: source.includePrereleases,
            });
            setEditing(true);
          }}
          variant="ghost"
        >
          Change
        </Button>
        <Button
          disabled={busy}
          onClick={() => void run(() => change("DELETE"))}
          variant="ghost"
        >
          Disconnect
        </Button>
      </div>
    </Group>
  );
}

function Trouble({ message }: { message: string }) {
  return message ? (
    <p className="text-ui text-stop" role="alert">
      {message}
    </p>
  ) : null;
}
