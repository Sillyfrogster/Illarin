"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bug,
  Flag,
  HeartHandshake,
  History,
  LayoutGrid,
  type LucideIcon,
  Menu,
  Newspaper,
  Search,
  ShieldOff,
  Undo2,
  UserRoundCog,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { NeedsTwoStep } from "@/components/account/NeedsTwoStep";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { Missing } from "@/components/layout/Missing";
import { SkipLink } from "@/components/layout/SkipLink";
import { Button } from "@/components/ui/button";
import { CommandMenu } from "@/components/ui/command-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { PageWaiting } from "@/components/ui/waiting";
import { readPeople } from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { useLate } from "@/lib/use-late";
import { useOpenErrors } from "./Errors";
import { HeldProvider, useHeld } from "./held";
import { useOpenCases } from "./reports-table";

type Place = {
  admin?: boolean;
  owner?: boolean;
  href: string;
  icon: LucideIcon;
  label: string;
};
const PLACES: { name: string; places: Place[] }[] = [
  {
    name: "",
    places: [{ href: "/staff", icon: LayoutGrid, label: "Overview" }],
  },
  {
    name: "Moderation",
    places: [
      { href: "/staff/reports", icon: Flag, label: "Reports" },
      { href: "/staff/removed", icon: ShieldOff, label: "Taken down" },
      { href: "/staff/people", icon: UsersRound, label: "People" },
      { href: "/staff/record", icon: History, label: "Record" },
    ],
  },
  {
    name: "Site",
    places: [
      { href: "/staff/activity", icon: Activity, label: "Activity" },
      { admin: true, href: "/staff/errors", icon: Bug, label: "Errors" },
      { admin: true, href: "/staff/blog", icon: Newspaper, label: "Blog" },
      {
        admin: true,
        href: "/staff/team",
        icon: UserRoundCog,
        label: "Team and alerts",
      },
      {
        href: "/staff/support",
        icon: HeartHandshake,
        label: "Support",
        owner: true,
      },
    ],
  },
];

export function StaffShell({ children }: { children: ReactNode }) {
  const { account, owner, twoStep } = useAuth();
  if (account === undefined)
    return <PageWaiting>Checking your account…</PageWaiting>;
  if (account?.role !== "admin" && account?.role !== "moderator")
    return <Missing />;
  if (!twoStep) return <NeedsTwoStep />;
  return (
    <HeldProvider>
      <Frame isAdmin={account.role === "admin"} isOwner={owner}>
        {children}
      </Frame>
    </HeldProvider>
  );
}

function Frame({
  children,
  isAdmin,
  isOwner,
}: {
  children: ReactNode;
  isAdmin: boolean;
  isOwner: boolean;
}) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [finding, setFinding] = useState(false);
  const groups = PLACES.map((group) => ({
    ...group,
    places: group.places.filter(
      (one) => (!one.admin || isAdmin) && (!one.owner || isOwner),
    ),
  }));
  const places = groups.flatMap((one) => one.places);
  const here =
    places.find(
      (one) => one.href !== "/staff" && pathname.startsWith(one.href),
    ) ?? places[0];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setFinding((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="staff">
      <SkipLink />
      <aside className="flex w-56 shrink-0 flex-col bg-[var(--staff-rail)] max-lg:hidden">
        <Rail groups={groups} here={here.href} />
      </aside>
      <MobileDrawer
        onClose={() => setMenu(false)}
        open={menu}
        title="Staff pages"
      >
        <Rail groups={groups} here={here.href} onGo={() => setMenu(false)} />
      </MobileDrawer>
      <main className="staff-main" id="main-content">
        <header className="flex h-14 shrink-0 items-center gap-2 px-3 md:px-4">
          <Button
            aria-label="Staff pages"
            className="lg:hidden"
            onClick={() => setMenu(true)}
            size="icon"
            variant="ghost"
          >
            <Menu aria-hidden="true" />
          </Button>
          <h1 className="min-w-0 truncate text-name-s font-semibold tracking-[-0.02em] text-ink">
            {here.label}
          </h1>
          <button
            className={cn(
              "ml-auto flex h-control items-center gap-2.5 rounded-control bg-plane px-3 text-ui text-mute transition-colors duration-80 hover:text-ink md:w-80",
              focusRing,
            )}
            onClick={() => setFinding(true)}
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
            <span className="max-md:sr-only">Find a person</span>
            <Kbd className="ml-auto max-md:hidden">Ctrl K</Kbd>
          </button>
          <AccountMenu />
        </header>
        {children}
      </main>
      <Finder onOpenChange={setFinding} open={finding} places={places} />
    </div>
  );
}

function Rail({
  groups,
  here,
  onGo,
}: {
  groups: { name: string; places: Place[] }[];
  here: string;
  onGo?: () => void;
}) {
  const { closing } = useHeld();
  const waiting: Record<string, number> = {
    "/staff/errors": useOpenErrors().data?.open ?? 0,
    "/staff/reports": (useOpenCases().data?.counts.open ?? 0) - closing,
  };
  return (
    <>
      <Link
        className={cn(
          "flex h-14 shrink-0 items-center gap-2.5 rounded-chip px-5",
          focusRing,
        )}
        href="/staff"
        onClick={onGo}
      >
        <BrandLogo className="h-5" shape="mark" />
        <span className="text-article font-semibold text-ink">Staff</span>
      </Link>
      <nav
        aria-label="Staff pages"
        className="grid flex-1 content-start gap-5 overflow-y-auto px-3 py-2"
      >
        {groups.map(({ name, places }) => (
          <div key={name || "top"}>
            {name ? (
              <p className="px-2.5 pb-1.5 text-meta text-mute">{name}</p>
            ) : null}
            <ul className="m-0 grid list-none gap-0.5 p-0">
              {places.map((one) => (
                <li key={one.href}>
                  <Link
                    aria-current={one.href === here ? "page" : undefined}
                    className={cn(
                      "flex h-control items-center gap-2.5 rounded-control px-2.5 text-ui font-medium transition-colors duration-80",
                      focusRing,
                      one.href === here
                        ? "bg-fill-hover text-ink"
                        : "text-mute hover:text-ink",
                    )}
                    href={one.href}
                    onClick={onGo}
                  >
                    <one.icon
                      aria-hidden="true"
                      className={cn(
                        "size-4.5",
                        one.href === here && "text-accent",
                      )}
                      strokeWidth={1.75}
                    />
                    {one.label}
                    {waiting[one.href] > 0 ? (
                      <span className="ml-auto text-meta text-mute tabular-nums">
                        {waiting[one.href]}
                        <span className="sr-only"> open</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <Link
        className={cn(
          "mx-3 mb-2 flex h-control shrink-0 items-center gap-2.5 rounded-control px-2.5 text-ui font-medium text-mute hover:text-ink",
          focusRing,
        )}
        href="/browse"
      >
        <Undo2 aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
        Back to the site
      </Link>
    </>
  );
}

function Finder({
  onOpenChange,
  open,
  places,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  places: Place[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const find = useLate(query);
  const { data, isFetching } = useQuery({
    enabled: open && Boolean(find),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      readPeople({ find, order: "handle", show: "" }, 0, signal),
    queryKey: ["staff", "people", "find", find],
  });
  const needle = query.trim().toLowerCase();
  const found = [
    ...places
      .filter((one) => one.label.toLowerCase().includes(needle))
      .map((one) => ({
        group: "Pages",
        icon: one.icon,
        label: one.label,
        value: one.href,
      })),
    ...(needle ? (data?.people ?? []) : []).slice(0, 12).map((one) => ({
      description: one.displayName ? `@${one.handle}` : undefined,
      group: "People",
      icon: UsersRound,
      label: one.displayName || one.handle,
      value: `/staff/people?open=${one.handle}`,
    })),
  ];
  return (
    <Dialog
      onOpenChange={(next) => {
        if (next) setQuery("");
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent
        className="max-w-[34rem]"
        position="top"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Find</DialogTitle>
        <DialogDescription className="sr-only">
          Type a handle, a name or the name of a staff page.
        </DialogDescription>
        <CommandMenu
          autoFocus
          empty={
            isFetching || find !== query.trim()
              ? "Looking…"
              : "Nothing matches that."
          }
          items={found}
          label="Find a person"
          listClassName="max-h-[50vh]"
          onQueryChange={setQuery}
          onSelect={(item) => {
            onOpenChange(false);
            setQuery("");
            router.push(item.value);
          }}
          placeholder="A handle, a name or a page"
          query={query}
        />
      </DialogContent>
    </Dialog>
  );
}
