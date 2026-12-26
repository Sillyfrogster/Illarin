"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Rss } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { BlogCategory } from "@/lib/api/query";
import { archivePath, BLOG_HOME, feedAddresses } from "@/lib/blog-paths";
import { cn, focusRing } from "@/lib/cn";

export function BlogTabs({ categories }: { categories: BlogCategory[] }) {
  const pathname = usePathname();
  const still = useReducedMotion();
  const tabs = [
    { href: BLOG_HOME, name: "All posts" },
    ...categories.map((one) => ({
      href: archivePath("category", one.slug),
      name: one.label,
    })),
  ];
  const here =
    tabs
      .slice(1)
      .find(
        ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
      ) ?? tabs[0];
  return (
    <div className="flex min-h-control flex-wrap items-center gap-x-5 gap-y-2 pt-4 pb-2">
      <h1 className="text-section font-semibold tracking-[-0.02em] text-ink">
        Blog
        {here === tabs[0] ? null : (
          <span className="sr-only">, {here.name}</span>
        )}
      </h1>
      <nav aria-label="Kinds of post" className="min-w-0 max-sm:order-1">
        <ul className="m-0 flex list-none gap-1 p-0 max-sm:-ml-3.5">
          {tabs.map((tab) => (
            <li key={tab.href}>
              <Link
                aria-current={tab === here ? "page" : undefined}
                className={cn(
                  "relative isolate flex min-h-control items-center rounded-control px-3.5 text-ui font-medium whitespace-nowrap transition-colors duration-160",
                  focusRing,
                  tab === here ? "text-ink" : "text-mute hover:text-ink",
                )}
                href={tab.href}
              >
                {tab === here ? (
                  <motion.span
                    aria-hidden="true"
                    className="absolute inset-0 -z-1 rounded-control bg-fill"
                    layoutId="post-kind-here"
                    transition={
                      still
                        ? { duration: 0 }
                        : { type: "spring", duration: 0.42, bounce: 0.18 }
                    }
                  />
                ) : null}
                {tab.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Button
        render={<a href={feedAddresses(here.href).rss} />}
        className="ml-auto"
        variant="ghost"
      >
        <Rss aria-hidden="true" />
        RSS
      </Button>
    </div>
  );
}
