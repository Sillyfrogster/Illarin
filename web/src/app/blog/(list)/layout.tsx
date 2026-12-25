import { BlogTabs } from "@/components/blog/BlogTabs";
import { shellClasses } from "@/components/layout/Shell";
import { fetchPostCategories } from "@/lib/api/query";

export default async function BlogListLayout({
  children,
}: LayoutProps<"/blog">) {
  return (
    <div className={`${shellClasses} pb-chapter`}>
      <BlogTabs categories={await fetchPostCategories()} />
      {children}
    </div>
  );
}
