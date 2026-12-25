import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Front } from "@/components/blog/Front";
import { fetchPostArchive } from "@/lib/api/query";
import { blogAddress } from "@/lib/blog-address";
import { BLOG_DESCRIPTION, BLOG_TITLE, feedTypes } from "@/lib/blog-metadata";
import { BLOG_HOME } from "@/lib/blog-paths";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = {
  ...pageMetadata(BLOG_TITLE, BLOG_DESCRIPTION),
  title: { absolute: BLOG_TITLE },
  alternates: {
    canonical: blogAddress(BLOG_HOME),
    types: feedTypes(BLOG_HOME),
  },
};

export default async function BlogHomePage() {
  const archive = await fetchPostArchive({ page: 1 });
  if (!archive) notFound();
  return <Front address={BLOG_HOME} archive={archive} />;
}
