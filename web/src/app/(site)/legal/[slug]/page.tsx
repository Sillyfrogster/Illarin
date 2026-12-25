import { notFound } from "next/navigation";
import { WrittenPage } from "@/components/docs/WrittenPage";
import { pageMetadata } from "@/lib/site-metadata";
import { LEGAL, LEGAL_EFFECTIVE_DATE, readLegal } from "@/lib/written-pages";

const find = async (params: Promise<{ slug: string }>) => {
  const { slug } = await params;
  return LEGAL.find((page) => page.slug === slug);
};

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">) {
  const page = await find(params);
  return page ? pageMetadata(page.title, page.description) : {};
}

export default async function LegalPage({
  params,
}: PageProps<"/legal/[slug]">) {
  const page = await find(params);
  if (!page) notFound();
  return (
    <WrittenPage
      base="/legal"
      group="Terms and rules"
      note={`Since ${LEGAL_EFFECTIVE_DATE}`}
      pages={LEGAL}
      slug={page.slug}
      source={await readLegal(page.slug)}
    />
  );
}
