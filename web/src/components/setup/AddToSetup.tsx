"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import type { BrowseWork } from "@/lib/api/query";
import { ask } from "@/lib/api/request";
import type { NewSetup, SetupCard, SetupList } from "@/lib/api/shapes";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { MOST_WORKS, setupHref, setupName } from "@/lib/setups";
import { signInHref } from "@/lib/sign-in";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";
import { SetupWings } from "./SetupWings";
import { changeSetup } from "./setup-context";

export const newSetup = (work?: string) =>
  ask<NewSetup>("POST", "/setups", {
    body: { items: work ? [{ work, words: "" }] : [], name: "", note: "" },
  });

export function AddToSetup({
  onOpenChange,
  open,
  work,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  work: Pick<BrowseWork, "id" | "name">;
}) {
  const { account } = useAuth();
  const back = workHref(work.id, work.name);
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-lg">
        <div className="min-h-0 overflow-y-auto p-6 sm:p-8">
          <DialogTitle className="pr-10 text-title leading-tight font-semibold text-balance">
            Add {workDisplayName(work.name)} to a setup
          </DialogTitle>
          {account?.emailVerified ? (
            <Own maker={account.handle} work={work} />
          ) : (
            <>
              <p className="mt-3 text-ui text-mute">
                A setup is a page of works that go together, with your words
                beside each one.
              </p>
              <Button
                render={
                  <Link
                    href={
                      account
                        ? `/verify-email?returnTo=${encodeURIComponent(back)}`
                        : signInHref(back, "setup")
                    }
                  />
                }
                className="mt-6 w-full"
                variant="primary"
              >
                {account ? "Verify email" : "Sign in"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Own({ maker, work }: { maker: string; work: Pick<BrowseWork, "id"> }) {
  const router = useRouter();
  const query = useQueryClient();
  const key = ["setups", work.id];
  const [busy, setBusy] = useState<string>();
  const { data, isError, refetch } = useQuery({
    queryFn: async ({ signal }) => {
      const { error, value } = await ask<SetupList>(
        "GET",
        `/profiles/${encodeURIComponent(maker)}/setups`,
        { query: { work: work.id }, signal },
      );
      if (!value) throw new Error(error);
      return value.setups;
    },
    queryKey: key,
    staleTime: 0,
  });

  async function add(setup: SetupCard) {
    setBusy(setup.id);
    const { error } = await changeSetup(setup.id, {
      act: "add",
      work: work.id,
    });
    await query.invalidateQueries({ queryKey: key });
    setBusy(undefined);
    if (error) toast.error(error);
  }

  async function start() {
    setBusy("new");
    const { error, value } = await newSetup(work.id);
    if (value) return router.push(`/s/${value.id}?edit=true`);
    setBusy(undefined);
    toast.error(error ?? "");
  }

  if (isError)
    return (
      <div className="mt-6 flex items-center gap-4">
        <p className="text-ui text-mute">Your setups didn’t load.</p>
        <Button onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  return (
    <>
      <ul
        aria-busy={!data || undefined}
        className="m-0 -mx-3 mt-5 grid list-none p-0"
      >
        {data?.map((setup) => (
          <li key={setup.id}>
            <Choice
              busy={busy === setup.id}
              onAdd={() => void add(setup)}
              setup={setup}
            />
          </li>
        ))}
      </ul>
      <Button
        className={cn("w-full", data?.length ? "mt-4" : "mt-1")}
        disabled={!data}
        loading={busy === "new"}
        onClick={() => void start()}
        variant={data?.length ? "secondary" : "primary"}
      >
        <Plus aria-hidden="true" /> New setup
      </Button>
    </>
  );
}

function Choice({
  busy,
  onAdd,
  setup,
}: {
  busy: boolean;
  onAdd: () => void;
  setup: SetupCard;
}) {
  const full = setup.count >= MOST_WORKS;
  const state = setup.has
    ? setup.waiting
      ? "Added. Visitors see it once you publish"
      : "Added"
    : full
      ? `Full, with ${MOST_WORKS} works`
      : `${setup.count === 1 ? "1 work" : `${setup.count} works`}${setup.place === "draft" ? ", draft" : ""}`;
  const row = (
    <>
      <SetupWings className="w-16! shrink-0" works={setup.works} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-semibold text-ink">
          {setupName(setup.name)}
        </span>
        <span aria-live="polite" className="block text-meta text-mute">
          {state}
        </span>
      </span>
    </>
  );
  const look = cn(
    "flex w-full items-center gap-4 rounded-control px-3 py-2.5 text-left",
    focusRing,
  );
  if (setup.has)
    return (
      <div className={look}>
        {row}
        <Check aria-hidden="true" className="size-4 text-accent" />
        <Button
          render={
            <Link href={`${setupHref(setup.id, setup.name)}?edit=true`} />
          }
          size="compact"
        >
          Open
        </Button>
      </div>
    );
  return (
    <button
      className={cn(
        look,
        "cursor-pointer hover:bg-fill disabled:cursor-default disabled:opacity-50",
      )}
      disabled={full || busy}
      onClick={onAdd}
      type="button"
    >
      {row}
      <Plus aria-hidden="true" className="size-4 text-mute" />
    </button>
  );
}
