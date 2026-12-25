type Words = { type: 10; content: string };
type Pictures = {
  type: 12;
  items: { media: { url: string }; description?: string }[];
};
type Buttons = {
  type: 1;
  components: { type: 2; style: 5; label: string; url: string }[];
};

export type DiscordCard = {
  component: {
    type: 17;
    accent_color: number;
    components: (Words | Pictures | Buttons)[];
  };
};

type Way = { label: string; url: string };

export type CardWords = {
  about?: string;
  buttons: Way[];
  color: string;
  facts?: string[];
  line?: string;
  links?: Way[];
  picture: { alt: string; url: string };
  views?: string[];
};

// Discord shows nothing at all when a card is longer than this
const LONGEST = 3000;
const BUTTON = 80;

// a creator's own marks must show as written, not turn into Discord formatting
export const asWritten = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\*_~`|<>[\]()#@-]/g, "\\$&");

const say = (content: string): Words => ({ type: 10, content });
const show = (items: Pictures["items"]): Pictures => ({ type: 12, items });

function build(words: CardWords): DiscordCard {
  const { about, buttons, color, facts, line, links, picture, views } = words;
  return {
    component: {
      type: 17,
      accent_color: Number.parseInt(color.slice(1), 16),
      components: [
        show([{ media: { url: picture.url }, description: picture.alt }]),
        ...(about ? [say(asWritten(about))] : []),
        ...(line ? [say(`> “${asWritten(line)}”`)] : []),
        ...(links?.length
          ? [
              say(
                links
                  .map(({ label, url }) => `[${asWritten(label)}](${url})`)
                  .join(" · "),
              ),
            ]
          : []),
        ...(views?.length
          ? [show(views.map((url) => ({ media: { url } })))]
          : []),
        ...(facts?.length
          ? [say(`-# ${facts.map(asWritten).join(" · ")}`)]
          : []),
        {
          type: 1,
          components: buttons.map(({ label, url }) => ({
            type: 2,
            style: 5,
            label: label.slice(0, BUTTON),
            url,
          })),
        },
      ],
    },
  };
}

export function discordCard(words: CardWords): DiscordCard {
  const kept = { ...words };
  for (const part of ["links", "line", "views", "about"] as const) {
    const card = build(kept);
    if (Buffer.byteLength(JSON.stringify(card)) <= LONGEST) return card;
    delete kept[part];
  }
  return build(kept);
}
