import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { Front } from "@/components/blog/Front";
import { fetchPostArchive } from "@/lib/api/query";
import { BLOG_DESCRIPTION, blogMetadata } from "@/lib/blog-metadata";
import { BLOG_HOME, pageAddress } from "@/lib/blog-paths";

export async function generateMetadata({
  params,
}: PageProps<"/blog/page/[number]">): Promise<Metadata> {
  const page = readPage((await params).number);
  return blogMetadata(
    `Page ${page}`,
    BLOG_DESCRIPTION,
    pageAddress(BLOG_HOME, page),
    BLOG_HOME,
  );
}

export default async function BlogArchivePage({
  params,
}: PageProps<"/blog/page/[number]">) {
  const page = readPage((await params).number);
  if (page === 1) permanentRedirect(BLOG_HOME);
  const archive = await fetchPostArchive({ page });
  if (!archive || archive.posts.length === 0) notFound();
  return <Front address={BLOG_HOME} archive={archive} />;
}

function readPage(number: string): number {
  if (!/^[1-9][0-9]*$/.test(number)) notFound();
  return Number(number);
}
