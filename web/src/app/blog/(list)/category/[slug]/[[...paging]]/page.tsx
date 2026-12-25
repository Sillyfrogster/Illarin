import type { Metadata } from "next";
import { Front } from "@/components/blog/Front";
import { archiveDescription, blogMetadata } from "@/lib/blog-metadata";
import { categoryArchive } from "@/lib/category-archive";

export async function generateMetadata({
  params,
}: PageProps<"/blog/category/[slug]/[[...paging]]">): Promise<Metadata> {
  const { slug, paging } = await params;
  const { found, address, canonical } = await categoryArchive(slug, paging);
  return blogMetadata(
    found.label,
    archiveDescription(found.label),
    canonical,
    address,
  );
}

export default async function CategoryArchivePage({
  params,
}: PageProps<"/blog/category/[slug]/[[...paging]]">) {
  const { slug, paging } = await params;
  const { archive, found, address } = await categoryArchive(slug, paging);
  return <Front address={address} archive={archive} here={found.label} />;
}
