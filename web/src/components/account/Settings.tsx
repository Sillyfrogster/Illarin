"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ConnectedApps } from "@/components/connect/ConnectedApps";
import { Shell } from "@/components/layout/Shell";
import { SupportRows } from "@/components/support/SupportRows";
import { Alert } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { AppName } from "@/lib/api/query";
import type { Account, AccountSecurity } from "@/lib/api/shapes/account";
import { type OwnIdentity, useAuth, useOwnAccount } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { portraitGround } from "@/lib/portrait-tone";
import { AccountRows, WayInRows } from "./AccountRows";
import {
  AdultChoice,
  AppChoice,
  adultNote,
  useBrowseChoices,
} from "./BrowseChoices";
import { DataRows } from "./DataRows";
import { DeviceRows } from "./DeviceRows";
import { NotificationRows } from "./NotificationRows";
import { ask } from "./request";
import { RowAction, SettingsRow, SettingsSection } from "./SettingsRow";
import { StorageRows } from "./StorageRows";
import { TwoStepRow } from "./TwoStepRow";

const SECURITY_KEY = ["account", "security"] as const;

async function readSecurity() {
  const answer = await ask<AccountSecurity>("GET", "/v1/account/security");
  if (answer.trouble) throw new Error(answer.trouble.error);
  return answer.data;
}

export function Settings({
  account: first,
  apps,
  identity: firstIdentity,
  notice,
}: {
  account: Account;
  apps: AppName[];
  identity: OwnIdentity;
  notice?: { message: string; tone: "done" | "stop" };
}) {
  const account = useOwnAccount(first);
  const { account: now, identity: known } = useAuth();
  const identity = now ? known : firstIdentity;
  const queryClient = useQueryClient();
  const security = useQuery({
    queryFn: readSecurity,
    queryKey: SECURITY_KEY,
    retry: 1,
  });
  const choices = useBrowseChoices(apps);
  const reread = () =>
    queryClient.invalidateQueries({ queryKey: SECURITY_KEY });

  if (!account) return null;
  const name = identity.displayName || account.handle;

  return (
    <Shell className="grid items-start gap-x-16 gap-y-10 pt-10 pb-chapter lg:grid-cols-[17rem_minmax(0,48rem)]">
      <aside className="flex items-center bigtext:flex-wrap gap-4 lg:sticky lg:top-[calc(var(--header-height)+2.5rem)] lg:grid lg:justify-items-start lg:gap-5">
        <Avatar className="size-20 rounded-plate lg:size-44">
          {identity.avatarUrl ? (
            <AvatarImage alt="" src={identity.avatarUrl} />
          ) : null}
          <AvatarFallback
            aria-hidden="true"
            className={cn(
              "text-title lg:text-display",
              portraitGround(account.handle),
            )}
            delay={identity.avatarUrl ? 600 : 0}
          >
            {account.handle.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="text-name-m font-semibold tracking-[-0.02em] wrap-anywhere text-ink">
            {name}
          </p>
          <Link
            className="mt-1 inline-block text-ui font-medium text-accent underline-offset-4 hover:underline"
            href={`/@${account.handle}`}
          >
            Edit your profile
          </Link>
        </div>
      </aside>
      <div className="min-w-0">
        <h1 className="mb-9 text-title font-semibold tracking-[-0.03em] text-ink">
          Settings
        </h1>
        {notice ? (
          <div className="mb-8">
            <Alert tone={notice.tone}>{notice.message}</Alert>
          </div>
        ) : null}
        <SettingsSection id="account" title="Account">
          <AccountRows
            account={account}
            onChanged={reread}
            security={security.data}
          />
        </SettingsSection>
        <SettingsSection id="security" title="Signing in">
          <WayInRows account={account} onChanged={reread} />
          <TwoStepRow
            handle={account.handle}
            onChanged={reread}
            security={security.data}
            staff={account.role !== "user"}
            verified={account.emailVerified}
          />
          {security.data ? (
            <DeviceRows devices={security.data.devices} onChanged={reread} />
          ) : security.isError ? (
            <SettingsRow
              action={
                <RowAction
                  about="Devices"
                  onClick={() => void security.refetch()}
                >
                  Try again
                </RowAction>
              }
              label="Devices"
              value="Your devices didn't load."
            />
          ) : null}
        </SettingsSection>
        <SettingsSection id="browse" title="Browse">
          <SettingsRow
            label="Your app"
            note={<p className="pt-1.5">Browse shows what works in it.</p>}
            value={<AppChoice choices={choices} />}
          />
          <SettingsRow
            label="Adult works"
            note={<p className="pt-1.5">{adultNote(choices)}</p>}
            value={<AdultChoice choices={choices} />}
          />
          {choices.failed ? (
            <p className="text-ui text-stop sm:pl-42" role="alert">
              That wasn&rsquo;t saved. Try again.
            </p>
          ) : null}
        </SettingsSection>
        <NotificationRows handle={account.handle} />
        <SettingsSection id="connected-apps" title="Linked apps">
          <ConnectedApps />
        </SettingsSection>
        <SupportRows />
        <StorageRows handle={account.handle} />
        <SettingsSection id="your-data" title="Your data">
          <DataRows account={account} />
        </SettingsSection>
      </div>
    </Shell>
  );
}
