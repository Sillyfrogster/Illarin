import { SiDiscord } from "@icons-pack/react-simple-icons";
import Link from "next/link";
import { shellClasses } from "@/components/layout/Shell";
import { BLOG_HOME } from "@/lib/blog-paths";
import { cn, navLink } from "@/lib/cn";
import { DISCORD_INVITE } from "@/lib/contact";
import { supportAt } from "@/lib/support";
import { LEGAL } from "@/lib/written-pages";
import { FooterAppearance } from "./FooterAppearance";
import { FooterBill } from "./FooterBill";

const PLACES = [
  { label: "About Illarin", href: "/about" },
  { label: "Blog", href: BLOG_HOME },
  { label: "Docs", href: "/docs" },
];

const QUIET =
  "flex min-h-control items-center text-meta text-mute hover:text-ink";

export function SiteFooter() {
  const { month, share } = supportAt("some");
  return (
    <footer className="mt-chapter bg-field pb-8">
      <div className={shellClasses}>
        <div className="flex flex-wrap items-center justify-between gap-x-14 gap-y-8">
          <FooterBill month={month} share={share} />
          <nav aria-label="Site">
            <ul className="-my-1 flex list-none flex-wrap gap-x-7">
              {PLACES.map(({ href, label }) => (
                <li key={href}>
                  <Link className={navLink} href={href}>
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  className={cn(navLink, "gap-2")}
                  href={DISCORD_INVITE}
                  rel="noopener"
                  target="_blank"
                >
                  <SiDiscord aria-hidden="true" className="size-4" title="" />
                  Discord
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-10 border-t border-edge/60 pt-4">
          <nav aria-label="Legal documents">
            <ul className="flex list-none flex-wrap gap-x-6">
              {LEGAL.map(({ slug, title }) => (
                <li key={slug}>
                  <Link className={QUIET} href={`/legal/${slug}`}>
                    {title}
                  </Link>
                </li>
              ))}
              <li>
                <Link className={QUIET} href="/takedown">
                  Ask for a takedown
                </Link>
              </li>
              <li>
                <a
                  className={QUIET}
                  download
                  href="/brand/illarin-brandkit.zip"
                >
                  Brand kit
                </a>
              </li>
            </ul>
          </nav>
          <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between">
            <p className="text-meta text-mute">© 2026 Illarin</p>
            <FooterAppearance />
          </div>
        </div>
      </div>
    </footer>
  );
}
