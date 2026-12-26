"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Butterfly } from "@/components/brand/Butterfly";
import { TypeMark } from "@/components/browse/TypeMark";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import type { BrowseType } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import type { HomeWork } from "@/lib/home-works";
import { signInHref } from "@/lib/sign-in";
import { useDroppedFiles } from "@/lib/use-dropped-files";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { Covers } from "./Covers";
import { FromGitHub } from "./FromGitHub";
import { type Going, said, usePicture } from "./going";
import { sendFile } from "./send-file";

const AT_ONCE = 2;

const READS: [BrowseType, string, RegExp][] = [
  ["character", "PNG, CHARX, JSON", /^image|json/],
  ["lorebook", "JSON", /json/],
  ["preset", "JSON", /json/],
  ["theme", "JSON, ZIP", /json|zip/],
  ["pack", "JSON", /json/],
  ["extension", "ZIP, GitHub", /zip/],
];

export function UploadFlow({ covers }: { covers: HomeWork[] }) {
  const { account } = useAuth();
  const router = useRouter();
  const [all, setAll] = useState<Going[]>([]);
  const [github, setGithub] = useState(false);
  const [turn, setTurn] = useState(0);
  const stage = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const next = useRef(0);
  const ready = Boolean(account?.emailVerified);
  const over = useDroppedFiles(ready, add);

  const change = (id: number, part: Partial<Going>) =>
    setAll((now) =>
      now.map((one) => (one.id === id ? { ...one, ...part } : one)),
    );

  function add(files: File[]) {
    setGithub(false);
    setAll((now) => [
      ...(now.length === 1 && now[0].error ? [] : now),
      ...files.map((file) => ({
        id: next.current++,
        file,
        sent: 0,
        started: false,
      })),
    ]);
  }

  const active = all.filter(
    (one) => one.started && !one.work && !one.error,
  ).length;
  const waiting =
    active < AT_ONCE ? all.find((one) => !one.started) : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Each file starts once, when its turn comes.
  useEffect(() => {
    if (!waiting) return;
    const { file, id } = waiting;
    change(id, { started: true });
    void sendFile(file, (sent) => change(id, { sent })).then((done) =>
      change(id, done),
    );
  }, [waiting?.id]);

  const only = all.length === 1 ? all[0] : undefined;
  const made = only?.work;
  useEffect(() => {
    if (made) router.push(`${workHref(made.id, made.name)}?edit`);
  }, [made, router]);

  const picture = usePicture(only?.file);
  const drafts = all.filter((one) => one.work).length;
  const left = all.filter((one) => !one.work && !one.error).length;
  const choose = () => picker.current?.click();
  const worn = covers[turn % (covers.length || 1)];
  const after = covers[(turn + 1) % (covers.length || 1)];
  const view = github ? "github" : only ? "one" : all.length ? "many" : "start";

  return (
    <section
      className="relative isolate flex min-h-[calc(100svh-var(--header-height))] flex-col"
      ref={stage}
    >
      <Butterfly
        full={only ? (only.error ? 0 : made ? 1 : only.sent) : 1}
        mood={
          over
            ? "chase"
            : left || made
              ? "carry"
              : only?.error
                ? "shut"
                : "rest"
        }
        onTurn={covers.length > 1 ? () => setTurn((now) => now + 1) : undefined}
        perch={view}
        picture={only ? picture : worn?.cover}
        stage={stage}
      />
      <input
        hidden
        multiple
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) add(files);
        }}
        ref={picker}
        type="file"
      />
      {after ? <link as="image" href={after.cover} rel="preload" /> : null}
      {view === "many" ? (
        <Shell className="pt-10 pb-24">
          <div className="mb-10 flex flex-wrap items-center gap-x-6 gap-y-5">
            <div className="h-14 w-20 shrink-0" data-perch="" />
            <h1
              aria-live="polite"
              className="min-w-0 flex-1 text-display font-semibold tracking-[-0.03em] text-ink"
            >
              {left
                ? `Uploading ${left} ${left === 1 ? "file" : "files"}`
                : drafts
                  ? `${drafts} ${drafts === 1 ? "draft" : "drafts"} ready`
                  : "None of these could be used"}
            </h1>
            <Button onClick={choose}>
              <Plus aria-hidden="true" /> Add files
            </Button>
          </div>
          <Covers
            all={all}
            onAway={(id) =>
              setAll((now) => now.filter((other) => other.id !== id))
            }
          />
        </Shell>
      ) : (
        <Shell className="flex flex-1 flex-col pt-6 pb-10">
          <div className="min-h-52 flex-1" data-perch="" />
          <p className="mt-2 mb-6 min-h-5 text-center text-meta text-mute">
            {!only && worn && worn.creator !== account?.handle ? (
              <Link
                className="hover:text-ink hover:underline"
                href={worn.href}
                target="_blank"
              >
                {worn.name} by {worn.creator}
              </Link>
            ) : null}
          </p>
          {github ? (
            <FromGitHub onBack={() => setGithub(false)} />
          ) : only ? (
            <Words
              said={
                <span
                  aria-live="polite"
                  className={only.error ? "text-stop" : undefined}
                >
                  {said(only)}
                </span>
              }
              title={made?.name || only.file.name}
            >
              {only.error ? (
                <Button
                  className="h-12 px-7"
                  onClick={choose}
                  variant="primary"
                >
                  Choose another file
                </Button>
              ) : null}
            </Words>
          ) : account === null ? (
            <Words said="An account is free." title="Sign in to upload">
              <Button
                render={<Link href={signInHref("/upload", "upload")} />}
                className="h-12 px-7"
                variant="primary"
              >
                Sign in
              </Button>
            </Words>
          ) : account && !ready ? (
            <Words
              said="Open the link Illarin emailed you, then come back."
              title="Verify your email to upload"
            >
              <Button
                render={<Link href="/verify-email?returnTo=%2Fupload" />}
                className="h-12 px-7"
                variant="primary"
              >
                Verify email
              </Button>
            </Words>
          ) : (
            <Words
              said="Each one becomes a draft only you can see."
              title={
                over ? (
                  "Let go to upload"
                ) : (
                  <>
                    <span className="pointer-coarse:hidden">
                      Drop your files here
                    </span>
                    <span className="hidden pointer-coarse:inline">
                      Upload your files
                    </span>
                  </>
                )
              }
            >
              <Button
                className="h-12 px-7"
                disabled={!ready}
                onClick={choose}
                variant="primary"
              >
                Choose files
              </Button>
              <Button
                className="h-12 px-7"
                disabled={!ready}
                onClick={() => setGithub(true)}
              >
                From GitHub
              </Button>
            </Words>
          )}
          {github ? null : <Kinds held={over} hidden={Boolean(only)} />}
        </Shell>
      )}
    </section>
  );
}

function Words({
  children,
  said: line,
  title,
}: {
  children?: ReactNode;
  said: ReactNode;
  title: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-7">
      <div className="min-w-0">
        <h1 className="-mb-[0.15em] line-clamp-2 pb-[0.15em] text-hero font-semibold tracking-[-0.035em] text-balance wrap-anywhere text-ink">
          {title}
        </h1>
        <p className="mt-3 text-lede text-ink/80">{line}</p>
      </div>
      <div className="flex flex-wrap gap-3 lg:pb-1.5">{children}</div>
    </div>
  );
}

// what Illarin reads, with only the kinds a held file could be left lit
function Kinds({ held, hidden }: { held: string[] | null; hidden: boolean }) {
  const known = held?.filter(Boolean) ?? [];
  return (
    <ul
      className={cn(
        "m-0 mt-12 grid list-none grid-cols-2 gap-x-6 gap-y-5 p-0 transition-opacity duration-200 sm:grid-cols-3 lg:grid-cols-6",
        hidden && "invisible opacity-0",
      )}
    >
      {READS.map(([type, formats, reads]) => {
        const fits = known.some((one) => reads.test(one));
        return (
          <li
            className={cn(
              "flex items-start gap-3 transition-opacity duration-200",
              known.length && !fits && "opacity-30",
            )}
            key={type}
          >
            <TypeMark
              className={cn(
                "mt-0.5 size-5 shrink-0 transition-colors duration-200",
                fits ? "text-accent" : "text-mute",
              )}
              type={type}
            />
            <span>
              <span className="block text-ui font-semibold text-ink">
                {TYPE_LABELS[type]}
              </span>
              <span className="block text-meta text-mute">{formats}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
