import { notFound } from "next/navigation";
import { WrittenPage } from "@/components/docs/WrittenPage";
import { pageMetadata } from "@/lib/site-metadata";
import { DOCS, readDoc } from "@/lib/written-pages";

const find = async (params: Promise<{ slug: string }>) => {
  const { slug } = await params;
  return DOCS.find((page) => page.slug === slug);
};

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">) {
  const page = await find(params);
  return page ? pageMetadata(page.title, page.description) : {};
}

export default async function DocPage({ params }: PageProps<"/docs/[slug]">) {
  const page = await find(params);
  if (!page) notFound();
  return (
    <WrittenPage
      base="/docs"
      group="Guides"
      pages={DOCS}
      slug={page.slug}
      source={await readDoc(page.slug)}
    />
  );
}
