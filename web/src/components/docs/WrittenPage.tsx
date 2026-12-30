import Link from "next/link";
import { ArticleContents } from "@/components/blog/ArticleContents";
import { Shell } from "@/components/layout/Shell";
import { DocMarkdown, docSections } from "./DocMarkdown";

export function WrittenPage({
  base,
  group,
  note,
  pages,
  slug,
  source,
}: {
  base: string;
  group: string;
  note?: string;
  pages: { slug: string; title: string }[];
  slug: string;
  source: string;
}) {
  return (
    <Shell className="pt-8 pb-chapter lg:pt-14">
      <div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="grid min-w-0 gap-6 lg:sticky lg:top-[calc(var(--header-height)+2rem)] lg:max-h-[calc(100dvh-var(--header-height)-3rem)] lg:overflow-y-auto">
          <nav aria-label={group}>
            <ul className="m-0 flex list-none flex-wrap gap-x-6 p-0 lg:grid">
              {pages.map((page) => (
                <li key={page.slug}>
                  <Link
                    aria-current={page.slug === slug ? "page" : undefined}
                    className="flex min-h-control items-center text-ui text-mute hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
                    href={`${base}/${page.slug}`}
                  >
                    {page.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ArticleContents
            entries={docSections(source).map(({ id, title }) => ({
              anchor: id,
              label: title,
              level: 2,
            }))}
            label="On this page"
          />
        </aside>
        <article className="min-w-0 max-w-[40rem]">
          <h1 className="text-display font-semibold tracking-[-0.035em] text-balance text-ink">
            {pages.find((page) => page.slug === slug)?.title}
          </h1>
          {note ? <p className="mt-3 text-ui text-mute">{note}</p> : null}
          <DocMarkdown source={source} />
        </article>
      </div>
    </Shell>
  );
}
