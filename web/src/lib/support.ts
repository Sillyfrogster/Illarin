export const PRICE = 3;
// what one payment leaves after 10% to Patreon and 2.9% and 30 cents to the card
const KEPT = PRICE * (1 - 0.1 - 0.029) - 0.3;
export const BILL = 31;
export const SUPPORT_PAGE = "https://www.patreon.com";

export const AGES = [
  { label: "First month", months: 1 },
  { label: "3 months", months: 3 },
  { label: "6 months", months: 6 },
  { label: "1 year", months: 12 },
  { label: "18 months", months: 18 },
  { label: "2 years", months: 24 },
] as const;

export const NAME_STYLES = [
  { label: "Plain", value: "plain" },
  { label: "Violet", value: "violet" },
  { label: "Dusk", value: "dusk" },
  { label: "Rose", value: "rose" },
  { label: "Ember", value: "ember" },
  { label: "Gold", value: "gold" },
  { label: "Mint", value: "mint" },
  { label: "Frost", value: "frost" },
  { label: "Silver", value: "silver" },
] as const;
export type NameStyle = (typeof NAME_STYLES)[number]["value"];

export type Supporter = { handle: string; months: number; name: NameStyle };
export type Donor = { handle: string; months: number };

// made-up people, as are the donors below
const SUPPORTERS: Supporter[] = [
  { handle: "lampwright", months: 26, name: "gold" },
  { handle: "saltmarsh", months: 19, name: "ember" },
  { handle: "wintermarrow", months: 14, name: "dusk" },
  { handle: "quillon", months: 12, name: "plain" },
  { handle: "glasswharf", months: 8, name: "frost" },
  { handle: "marrowgate", months: 6, name: "mint" },
  { handle: "sedgewick", months: 4, name: "violet" },
  { handle: "oldlanternkeeper", months: 2, name: "plain" },
  { handle: "sixpence", months: 1, name: "rose" },
];

export const supporter = (handle: string) =>
  SUPPORTERS.find((one) => one.handle === handle.toLowerCase());

export const ageAt = (months: number) =>
  AGES.findLast((age) => months >= age.months)?.months ?? 1;

export type Level = "nobody" | "some" | "many";

export function supportAt(level: Level, now = new Date()) {
  const month = (ahead: number) =>
    new Date(now.getFullYear(), now.getMonth() + ahead).toLocaleString(
      "en-US",
      { month: "long" },
    );
  const people =
    level === "nobody" ? [] : level === "some" ? SUPPORTERS : crowd();
  const paid = Math.round(people.length * KEPT);
  return {
    ahead: level === "many" ? [1, 2, 3].map(month) : [],
    donors:
      level === "nobody"
        ? []
        : level === "some"
          ? DONORS
          : [...MORE, ...DONORS],
    alsoGave:
      level === "nobody" ? [] : level === "some" ? ALSO_GAVE : names(48, 7),
    month: month(0),
    paid,
    share: Math.min(100, Math.floor((paid / BILL) * 100)),
    supporters: people,
  };
}

const DONORS: Donor[] = [
  { handle: "ashgrove", months: 3 },
  { handle: "nightferry", months: 1 },
];
const MORE: Donor[] = [
  { handle: "the_long_winter_archive", months: 12 },
  { handle: "copperfinch", months: 6 },
  { handle: "maplecourt", months: 4 },
];
const ALSO_GAVE = ["pinfeather", "junebug", "harrowdeep"];

const FIRST =
  "amber ash briar cinder clover copper dew dusk echo fable fern frost gale glass hazel ink ivy juniper lark linden moss north onyx pale quill rook sable thistle umber willow".split(
    " ",
  );
const LAST =
  "bell brook crow dale fox gate hollow isle key lantern mere moth night oak path reed root song spire tide vale wren".split(
    " ",
  );
const names = (many: number, from: number) =>
  Array.from(
    { length: many },
    (_, at) =>
      `${FIRST[(at * 7 + from) % FIRST.length]}${LAST[(at * 5 + from * 3) % LAST.length]}`,
  );

function crowd(): Supporter[] {
  const more = names(205, 0).map((handle, at) => ({
    handle,
    months: 1 + Math.floor(27 * (((at * 37) % 205) / 205) ** 2.4),
    name:
      at % 3
        ? NAME_STYLES[(at * 5) % NAME_STYLES.length].value
        : ("plain" as const),
  }));
  return [...SUPPORTERS, ...more].sort((a, b) => b.months - a.months);
}
