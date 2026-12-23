import { Home } from "@/components/home/Home";
import { pageMetadata } from "@/lib/site-metadata";

// the works on show change, so the page is made when it is asked for
export const dynamic = "force-dynamic";

export const metadata = pageMetadata(
  "About",
  "What people publish on Illarin and what each kind does.",
);

export default function AboutPage() {
  return <Home />;
}
