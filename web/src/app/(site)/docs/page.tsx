import Link from "next/link";
import { docSections } from "@/components/docs/DocMarkdown";
import { Shell } from "@/components/layout/Shell";
import { cn, focusRing } from "@/lib/cn";
import { pageMetadata } from "@/lib/site-metadata";
import { DOCS, readDoc } from "@/lib/written-pages";

export const metadata = pageMetadata(
  "Docs",
  "Guides for linking an app and publishing an extension.",
);

export default async function DocsHome() {
  const guides = await Promise.all(
    DOCS.map(async (page) => ({
      ...page,
      sections: docSections(await readDoc(page.slug)),
    })),
  );
  return (
    <Shell className="pt-8 pb-chapter lg:pt-14">
      <h1 className="text-display font-semibold tracking-[-0.035em] text-ink">
        Docs
      </h1>
      <div className="mt-10 grid gap-x-16 gap-y-14 lg:grid-cols-2">
        {guides.map(({ description, sections, slug, title }) => (
          <section key={slug}>
            <h2 className="text-title font-semibold tracking-[-0.025em] text-balance">
              <Link
                className={cn(
                  "rounded-chip text-ink hover:text-accent",
                  focusRing,
                )}
                href={`/docs/${slug}`}
              >
                {title}
              </Link>
            </h2>
            <p className="mt-2 max-w-[46ch] text-article text-mute">
              {description}
            </p>
            <ul className="mt-5 grid list-none border-t border-rule p-0 pt-3">
              {sections.map((section) => (
                <li key={section.id}>
                  <Link
                    className="flex min-h-control items-center text-article text-ink hover:text-accent"
                    href={`/docs/${slug}#${section.id}`}
                  >
                    {section.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Shell>
  );
}
