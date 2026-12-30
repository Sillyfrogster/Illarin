import Link from "next/link";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { homeWorks } from "@/lib/home";
import { FileToPage } from "./FileToPage";
import { Opening } from "./Opening";
import { Scene } from "./Scene";
import "./home.css";

export async function Home() {
  const { examples, looks, made, wall } = await homeWorks();
  return (
    <>
      <section className="opening">
        <Shell className="opening-words flex flex-wrap items-end justify-between gap-x-10 gap-y-7 pb-12 lg:pb-14">
          <div>
            <h1 className="text-hero font-semibold tracking-[-0.035em] text-balance text-ink">
              Characters for AI roleplay
            </h1>
            <p className="mt-3 text-lede text-ink/80">
              Free to download, for SillyTavern and Lumiverse.
            </p>
          </div>
          <div className="relative flex gap-3 lg:pb-1.5">
            <Button
              render={<Link href="/browse" />}
              className="h-12 px-7"
              variant="primary"
            >
              Browse
            </Button>
            <Button render={<Link href="/upload" />} className="h-12 px-7">
              Upload
            </Button>
            <a
              className="sr-only rounded-control bg-plane text-ui text-ink shadow-popover focus:not-sr-only focus:absolute focus:right-0 focus:bottom-full focus:mb-3 focus:flex focus:h-12 focus:items-center focus:px-4 focus:whitespace-nowrap"
              href="#kinds"
            >
              Skip the covers
            </a>
          </div>
        </Shell>
        <Opening works={wall} />
      </section>

      <Shell>
        <Scene examples={examples} looks={looks} />
      </Shell>

      {made ? (
        <Shell
          as="section"
          className="grid items-center gap-x-16 gap-y-12 pt-16 pb-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-24 lg:pb-40"
        >
          <div className="flex flex-col items-start gap-3">
            <h2 className="text-display font-semibold tracking-[-0.03em] text-ink">
              Publish your own
            </h2>
            <p className="text-lede text-ink/80">
              Upload the file and its page is ready.
            </p>
            <Button
              render={<Link href="/upload" />}
              className="mt-3"
              variant="primary"
            >
              Choose a file
            </Button>
          </div>
          <FileToPage {...made} />
        </Shell>
      ) : null}
    </>
  );
}
