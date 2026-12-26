import { Shell } from "@/components/layout/Shell";
import { Benefits } from "@/components/support/Benefits";
import { Donors, Supporters } from "@/components/support/People";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/site-metadata";
import {
  BILL,
  type Level,
  PRICE,
  SUPPORT_PAGE,
  supportAt,
} from "@/lib/support";

export const metadata = pageMetadata(
  "Support Illarin",
  "What Illarin costs to run and who pays for it.",
);

const LEVELS: Level[] = ["nobody", "some", "many"];
const HEADING =
  "text-center text-display font-semibold tracking-[-0.03em] text-balance text-ink";

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string }>;
}) {
  const { level: asked } = await searchParams;
  const level = LEVELS.find((one) => one === asked) ?? "some";
  const { ahead, alsoGave, donors, month, paid, share, supporters } =
    supportAt(level);
  return (
    <>
      <Shell as="section" className="support-opening">
        <div className="support-bill">
          <Sum amount={paid} side="paid">
            came in, after fees
          </Sum>
          <SupportButterfly fill={share} size="large" />
          <Sum amount={BILL} side="bill">
            for the server and domain
          </Sum>
        </div>
        <h1 className="mt-6 text-hero font-semibold tracking-[-0.035em] text-balance text-ink">
          {share === 0
            ? `${month} isn’t paid for yet`
            : share < 100
              ? `${month} is ${share}% paid for`
              : `${month} is paid for`}
        </h1>
        <p className="mt-3 text-lede text-pretty text-ink/80">
          {ahead.length
            ? `So are ${new Intl.ListFormat("en-US").format(ahead)}.`
            : "Everything on Illarin stays free either way."}
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button
            render={<a href={SUPPORT_PAGE} />}
            className="h-12 px-7"
            variant="primary"
          >
            Support for ${PRICE} a month
          </Button>
          <Button render={<a href={SUPPORT_PAGE} />} className="h-12 px-7">
            Donate once
          </Button>
        </div>
      </Shell>

      <Shell as="section" className="max-w-[72rem] pt-24 lg:pt-32">
        <h2 className={HEADING}>What ${PRICE} a month gets you</h2>
        <p className="mt-3 mb-12 text-center text-lede text-pretty text-ink/80">
          The butterfly changes the longer you support, and it’s yours to keep.
        </p>
        <Benefits />
      </Shell>

      {donors.length ? (
        <Shell as="section" className="max-w-[72rem] pt-28 lg:pt-36">
          <h2 className={cn(HEADING, "mb-12")}>Donors</h2>
          <Donors alsoGave={alsoGave} donors={donors} />
        </Shell>
      ) : null}

      {supporters.length ? (
        <Shell as="section" className="max-w-[72rem] pt-28 lg:pt-36">
          <h2 className={cn(HEADING, "mb-12")}>Supporters</h2>
          <Supporters people={supporters} />
        </Shell>
      ) : null}

      <Shell className="pt-16">
        <p className="mx-auto max-w-[36rem] text-center text-ui text-pretty text-mute">
          Money past the bill covers the next three months. After that it pays
          for the time spent building Illarin.
        </p>
      </Shell>
    </>
  );
}

function Sum({
  amount,
  children,
  side,
}: {
  amount: number;
  children: string;
  side: "bill" | "paid";
}) {
  return (
    <p className="support-sum" data-side={side}>
      <span className="text-title font-semibold tracking-[-0.03em] text-ink tabular-nums sm:text-display">
        ${amount}
      </span>
      <span className="text-ui text-mute sm:text-article">{children}</span>
    </p>
  );
}
