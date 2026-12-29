import { api } from "./api/client";
import type { Bill, NameStyle, OwnSupport, Supporters } from "./api/shapes";

export const PRICE = 3;
// hides everything about support while empty
export const SUPPORT_PAGE: string = "https://www.patreon.com/Illarin";

export const STYLE_SLOTS = { free: 3, supporter: 20 };

export const AGES = [
  { label: "First month", months: 1 },
  { label: "3 months", months: 3 },
  { label: "6 months", months: 6 },
  { label: "1 year", months: 12 },
  { label: "18 months", months: 18 },
  { label: "2 years", months: 24 },
] as const;

export const NAME_STYLES: { label: string; value: NameStyle }[] = [
  { label: "Plain", value: "plain" },
  { label: "Violet", value: "violet" },
  { label: "Dusk", value: "dusk" },
  { label: "Rose", value: "rose" },
  { label: "Ember", value: "ember" },
  { label: "Gold", value: "gold" },
  { label: "Mint", value: "mint" },
  { label: "Frost", value: "frost" },
  { label: "Silver", value: "silver" },
];

export const ageAt = (months: number) =>
  AGES.findLast((age) => months >= age.months)?.months ?? 1;

export const butterflyPicture = (months?: number, size = "") =>
  `/support/${months ? `butterfly-${ageAt(months)}` : "bill"}${size}.webp`;

export const monthsOf = (many: number) =>
  many === 1 ? "1 month" : `${many} months`;

export const inDollars = (cents: number) => Math.floor(cents / 100);

export const sharePaid = ({ cameIn, cents, leftOver }: Bill) =>
  Math.min(100, Math.floor(((cameIn + leftOver) / cents) * 100));

export function monthOf({ month }: Bill, ahead = 0): string {
  const [year, at] = month.split("-").map(Number);
  return new Date(Date.UTC(year, at - 1 + ahead)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
}

async function read<T>(path: string): Promise<T> {
  const { data } = await api<T>("GET", path, { cache: "no-store" });
  if (!data) throw new Error("The supporters didn't load");
  return data;
}

export const fetchSupporters = () => read<Supporters>("/v1/support");
export const fetchBill = () => read<Bill>("/v1/support/bill");
export const OWN_SUPPORT = {
  queryFn: () => read<OwnSupport>("/v1/account/support"),
  queryKey: ["account", "support"],
  retry: 1,
} as const;
