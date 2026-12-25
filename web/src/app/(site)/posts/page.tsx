import { YourPosts } from "@/components/blog/desk/YourPosts";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "Your posts",
  "What you’ve written for the Illarin blog.",
);

export default function YourPostsPage() {
  return <YourPosts />;
}
