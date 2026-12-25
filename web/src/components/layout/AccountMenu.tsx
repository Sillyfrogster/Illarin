"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { portraitGround } from "@/lib/portrait-tone";
import { signInHref } from "@/lib/sign-in";
import { AppearanceChoices } from "./AppearanceChoices";
import { DestinationIcon } from "./DestinationIcon";
import { accountDestinations, isCurrentPage } from "./destinations";
import { SIGN_OUT_FAILURE, useSignOut } from "./use-sign-out";

export function AccountMenu() {
  const pathname = usePathname();
  const { account, identity, writer } = useAuth();
  const [open, setOpen] = useState(false);
  const { signingOut, failed, signOut } = useSignOut();

  if (account === undefined) return <span className="block size-control" />;
  if (!account) return <SignInButton pathname={pathname} />;
  const destinations = accountDestinations(account, writer);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          className="relative rounded-full text-ink"
          size="icon"
          variant="ghost"
        >
          <Portrait
            className="size-7"
            handle={account.handle}
            picture={identity.avatarUrl}
          />
          {account.emailVerified ? null : (
            <Waiting className="absolute top-1 right-1 ring-2 ring-field" />
          )}
          <span className="sr-only">Account menu</span>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem asChild className="gap-3 py-2">
          <Link href={`/@${account.handle}`}>
            <Portrait
              className="size-10 text-lede"
              handle={account.handle}
              picture={identity.avatarUrl}
            />
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-medium">
                {identity.displayName || `@${account.handle}`}
              </span>
              <span className="block truncate text-meta text-mute">
                Your works and profile
              </span>
            </span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        {destinations.map(({ href, id, label }) => {
          const current = isCurrentPage(pathname, href);
          return (
            <DropdownMenuItem
              key={id}
              asChild
              data-current={current ? "page" : undefined}
            >
              <Link aria-current={current ? "page" : undefined} href={href}>
                <DestinationIcon id={id} />
                {label}
                {id === "verify" ? <Waiting className="ml-auto" /> : null}
              </Link>
            </DropdownMenuItem>
          );
        })}

        <DropdownMenuSeparator />
        <AppearanceChoices />

        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            signOut();
          }}
        >
          <LogOut aria-hidden="true" className="text-mute" />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
        {failed ? (
          <p role="alert" className="px-2.5 pt-1 pb-2 text-meta text-stop">
            {SIGN_OUT_FAILURE}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// marks the one thing left to do before someone can publish
const Waiting = ({ className }: { className: string }) => (
  <span
    aria-hidden="true"
    className={cn("size-2 rounded-full bg-accent", className)}
  />
);

const DOORS = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password"];

function SignInButton({ pathname }: { pathname: string }) {
  const back = pathname === "/" || DOORS.includes(pathname) ? "" : pathname;
  return (
    <Button asChild>
      <Link
        aria-current={pathname === "/sign-in" ? "page" : undefined}
        href={back ? signInHref(back) : "/sign-in"}
      >
        Sign in
      </Link>
    </Button>
  );
}

function Portrait({
  className,
  handle,
  picture,
}: {
  className: string;
  handle: string;
  picture: string | undefined;
}) {
  return (
    <Avatar className={cn("rounded-full", className)}>
      {picture ? <AvatarImage alt="" src={picture} /> : null}
      <AvatarFallback
        aria-hidden="true"
        className={portraitGround(handle)}
        delayMs={picture ? 600 : 0}
      >
        {handle.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
