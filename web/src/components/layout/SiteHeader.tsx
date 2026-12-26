"use client";

import { useMotionValueEvent, useScroll } from "framer-motion";
import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { cn, navLink } from "@/lib/cn";
import { AccountMenu } from "./AccountMenu";
import { BROWSE, UPLOAD } from "./destinations";
import { HeaderSearch, SearchBar } from "./HeaderSearch";
import { HomeLink } from "./HomeLink";
import { shellClasses } from "./Shell";

const ROW =
  "flex h-[var(--header-height)] items-center gap-x-2 sm:gap-x-3 md:gap-x-5";

export function SiteHeader() {
  const pathname = usePathname();
  const { asksAge, closesAt, lock } = useAuth();
  const shut = Boolean(asksAge || closesAt || lock);
  const { scrollY } = useScroll();
  const header = useRef<HTMLElement>(null);
  const scrollDirection = useRef({ direction: 0, anchor: 0 });
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searching, setSearching] = useState(false);

  useMotionValueEvent(scrollY, "change", (current) => {
    const previous = scrollY.getPrevious() ?? 0;
    const direction = Math.sign(current - previous);
    setScrolled(current > 0);
    if (current < 120) {
      setHidden(false);
      scrollDirection.current = { direction, anchor: current };
      return;
    }
    if (direction !== scrollDirection.current.direction) {
      scrollDirection.current = { direction, anchor: previous };
    }
    if (Math.abs(current - scrollDirection.current.anchor) < 12) return;
    if (direction < 0) setHidden(false);
    if (direction > 0 && !header.current?.contains(document.activeElement))
      setHidden(true);
  });

  const shownFor = useRef(pathname);
  const arrived = shownFor.current !== pathname;
  const away = hidden && !arrived;
  useEffect(() => {
    shownFor.current = pathname;
    setHidden(false);
    setSearching(false);
  }, [pathname]);

  useEffect(() => setScrolled(scrollY.get() > 0), [scrollY]);

  return (
    <header
      className={cn(
        "bar-fade sticky top-0 z-80 ease-(--ease-wipe) [view-transition-name:site-header] data-[scrolled=true]:bg-field",
        arrived
          ? "transition-none"
          : "transition-[translate,background-color] duration-240",
        away && "-translate-y-40",
      )}
      data-scrolled={scrolled}
      data-site-header-hidden={away}
      onFocusCapture={() => setHidden(false)}
      ref={header}
    >
      {searching ? <SearchBar onClose={() => setSearching(false)} /> : null}
      <div className={cn(shellClasses, ROW, searching && "max-md:hidden")}>
        <HomeLink />
        {shut ? null : (
          <>
            <Link
              aria-current={pathname === BROWSE.href ? "page" : undefined}
              className={cn(
                navLink,
                "px-1 hover:no-underline hover:text-accent",
              )}
              href={BROWSE.href}
            >
              {BROWSE.label}
            </Link>
            <HeaderSearch />
            <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
              {pathname === BROWSE.href ? null : (
                <Button
                  className="text-ink md:hidden"
                  onClick={() => setSearching(true)}
                  size="icon"
                  variant="ghost"
                >
                  <Search aria-hidden="true" />
                  <span className="sr-only">Search</span>
                </Button>
              )}
              <Button
                asChild
                className="publish max-sm:px-3 sm:mr-1 max-[400px]:size-control max-[400px]:p-0"
                variant="primary"
              >
                <Link
                  aria-current={pathname === UPLOAD.href ? "page" : undefined}
                  href={UPLOAD.href}
                >
                  <Plus
                    aria-hidden="true"
                    className="min-[401px]:max-sm:hidden"
                  />
                  <span className="max-[400px]:sr-only">{UPLOAD.label}</span>
                </Link>
              </Button>
              <NotificationBell />
              <AccountMenu />
            </div>
          </>
        )}
      </div>
    </header>
  );
}
