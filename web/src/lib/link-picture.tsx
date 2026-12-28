import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import type { Focus } from "./cover-focus";
import { readCover } from "./cover-tones";
import { BRAND_TONE, type Tone } from "./dress";
import { hexOf } from "./oklab";
import { CARD_SIZE, mediaUrl } from "./site-metadata";

export type LinkPicture = {
  about?: string;
  adult?: boolean;
  art: string[];
  facts?: string[];
  maker?: { name: string; portrait?: string };
  name: string;
  portrait?: string;
};

type Seen = {
  file: Buffer;
  focus: Focus;
  height: number;
  tone: Tone;
  width: number;
};
type Stop = [at: number, much: number];

const { height: TALL, width: WIDE } = CARD_SIZE;
const EDGE = 64;
const GAP = 6;
const MOST = 3;
const ART = { least: 440, most: 600, row: 620, wide: 720, words: 500 };
const WIDE_COVER = 1.2;
const PORTRAIT = 116;
const ABOUT = 33;
const BYLINE = { near: { face: 60, text: 36 }, far: { face: 54, text: 31 } };

async function see(url: string): Promise<Seen | undefined> {
  try {
    const from = new URL(url, mediaUrl);
    if (from.origin !== new URL(mediaUrl).origin) return;
    const answer = await fetch(from, {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!answer.ok) return;
    const file = Buffer.from(await answer.arrayBuffer());
    const [{ height, width }, { focus = { x: 50, y: 30 }, tones }] =
      await Promise.all([sharp(file).metadata(), readCover(url)]);
    return { file, focus, height, tone: tones[0] ?? BRAND_TONE, width };
  } catch {
    return;
  }
}

const between = (value: number, most: number) =>
  Math.round(Math.min(Math.max(value, 0), most));

// fills the tile with the picture, keeping the face a little above its middle
function fill({ file, focus, height, width }: Seen, across: number) {
  const scale = Math.max(across / width, TALL / height);
  const wide = Math.min(width, Math.round(across / scale));
  const tall = Math.min(height, Math.round(TALL / scale));
  return sharp(file)
    .extract({
      left: between((focus.x / 100) * width - wide / 2, width - wide),
      top: between((focus.y / 100) * height - tall * 0.43, height - tall),
      width: wide,
      height: tall,
    })
    .resize(across, TALL, { fit: "fill" })
    .flatten({ background: "#0a0a0a" })
    .png()
    .toBuffer();
}

const deep = ({ chroma, hue }: Tone, light = 0.14) =>
  hexOf([light, Math.min(chroma, 0.16) * 0.32, (hue * Math.PI) / 180]);

const sheet = (background: string) =>
  sharp({ create: { width: WIDE, height: TALL, channels: 3, background } });

function slope(color: string, stops: Stop[]): Buffer {
  const marks = stops
    .map(
      ([at, much]) =>
        `<stop offset="${at}" stop-color="${color}" stop-opacity="${much}"/>`,
    )
    .join("");
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${TALL}"><defs><linearGradient id="a">${marks}</linearGradient></defs><rect width="100%" height="100%" fill="url(#a)"/></svg>`,
  );
}

const flat = (base: Sharp, over: OverlayOptions[]) =>
  base.composite(over).png().toBuffer();

// the art runs on past its edge, mirrored and out of focus, so the name stands in its colors
async function beside(art: Buffer, across: number, tone: Tone, melts = true) {
  const left = WIDE - across;
  const start = left / WIDE;
  const end = melts ? (left + Math.min(across, 460) * 0.4) / WIDE : start;
  const mirrored = await sharp(art)
    .flop()
    .resize(left, TALL, { fit: "fill" })
    .toBuffer();
  const whole = await flat(sheet("#000"), [
    { input: mirrored, left: 0, top: 0 },
    { input: art, left, top: 0 },
  ]);
  const [soft, crisp] = await Promise.all([
    sharp(whole).blur(46).toBuffer(),
    flat(sharp(whole).ensureAlpha(), [
      {
        input: slope("#fff", [
          [start, 0],
          [end, 1],
        ]),
        blend: "dest-in",
      },
    ]),
  ]);
  return flat(sharp(soft), [
    { input: crisp },
    {
      input: slope(deep(tone), [
        [0, 0.88],
        [start * 0.8, 0.7],
        [end, 0],
      ]),
    },
  ]);
}

async function bare(lit: Seen | undefined) {
  const tone = lit?.tone ?? BRAND_TONE;
  const { hue, chroma } = tone;
  const glow = hexOf([0.5, Math.min(chroma, 0.16), (hue * Math.PI) / 180]);
  const [, , , mark] = await brand();
  const light = lit
    ? await sharp(await fill(lit, WIDE))
        .blur(90)
        .modulate({ saturation: 1.5 })
        .toBuffer()
    : await flat(sheet(glow), []);
  const white = mark.toString().replace(/fill="#\w+"/, 'fill="#fff"');
  const wings = await sharp(Buffer.from(white), { density: 500 })
    .resize({ width: 640 })
    .ensureAlpha()
    .composite([
      {
        input: Buffer.from([255, 255, 255, 34]),
        raw: { width: 1, height: 1, channels: 4 },
        tile: true,
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer({ resolveWithObject: true });
  return flat(sharp(light), [
    {
      input: slope(glow, [
        [0, 0.2],
        [1, 0.4],
      ]),
    },
    {
      input: slope(deep(tone), [
        [0, 0.9],
        [0.5, 0.66],
        [1, 0.2],
      ]),
    },
    {
      input: wings.data,
      left: WIDE - wings.info.width + 70,
      top: Math.round((TALL - wings.info.height) / 2),
    },
  ]);
}

async function row(covers: Seen[]): Promise<Buffer> {
  const each = Math.floor(
    (ART.row - GAP * (covers.length - 1)) / covers.length,
  );
  const tiles = await Promise.all(covers.map((one) => fill(one, each)));
  return sharp({
    create: {
      width: ART.row,
      height: TALL,
      channels: 3,
      background: "#0a0a0a",
    },
  })
    .composite(
      tiles.map((input, at) => ({ input, left: at * (each + GAP), top: 0 })),
    )
    .png()
    .toBuffer();
}

type Cast = { adult?: boolean; covers: Seen[]; maker?: Seen; own?: Seen };

async function scene({ adult, covers, maker, own }: Cast) {
  const [cover] = covers;
  if (!cover || adult)
    return { back: await bare(cover ?? own ?? maker), room: 860 };
  if (covers.length > 1)
    return {
      back: await beside(await row(covers), ART.row, cover.tone, false),
      room: WIDE - ART.row - EDGE - 28,
    };
  const shape = cover.width / cover.height;
  const across =
    shape > WIDE_COVER
      ? ART.wide
      : Math.round(Math.min(ART.most, Math.max(ART.least, TALL * shape)));
  return {
    back: await beside(await fill(cover, across), across, cover.tone),
    room: Math.max(WIDE - across - EDGE, ART.words),
  };
}

const read = (path: string) => readFile(join(process.cwd(), "public", path));
let kept: Promise<Buffer[]> | undefined;
const brand = () => {
  kept ??= Promise.all([
    read("fonts/Onest-SemiBold.ttf"),
    read("fonts/Onest-Medium.ttf"),
    read("brand/illarin-horizontal-white.svg"),
    read("brand/illarin-mark-on-dark.svg"),
    read("fonts/NotoSansMath-Symbols.ttf"),
  ]).catch((error) => {
    kept = undefined;
    throw error;
  });
  return kept;
};

const source = (file: Buffer, kind: string) =>
  `data:image/${kind};base64,${file.toString("base64")}`;

async function face(portrait: Seen | undefined, size: number) {
  if (!portrait) return;
  const file = await sharp(portrait.file)
    .resize(size * 2, size * 2)
    .png()
    .toBuffer();
  return source(file, "png");
}

// emoji and picture symbols would print as empty boxes
const lettered = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\p{Sc}\p{Sm}\s^`]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—|·•:~]+|[\s\-–—|·•:~]+$/gu, "");

const NARROW = /[\s.,:;'’"!|ilIjt1()[\]-]/;
const ems = (text: string) =>
  [...text].reduce(
    (sum, letter) =>
      sum +
      (NARROW.test(letter)
        ? 0.31
        : /[\p{Lu}mw\d]/u.test(letter)
          ? 0.7
          : /[\u2e80-\uffef]/.test(letter)
            ? 1
            : /\p{Sm}/u.test(letter)
              ? 0.8
              : 0.56),
    0,
  );

function linesAt(name: string, across: number) {
  let lines = 1;
  let used = 0;
  for (const word of name.split(" ")) {
    const wide = ems(word);
    if (wide > across) return Number.POSITIVE_INFINITY;
    if (used && used + 0.31 + wide > across) {
      lines += 1;
      used = wide;
    } else used += (used ? 0.31 : 0) + wide;
  }
  return lines;
}

const LEAST = 44;

// two lines read better than three, unless they make the name much smaller
function sizeOf(name: string, room: number, tall: number, most: number) {
  const within = (lines: number) => {
    let size = most;
    for (; size > LEAST; size -= 2) {
      const taken = linesAt(name, room / size);
      if (taken <= lines && taken * size * 1.03 <= tall) break;
    }
    return size;
  };
  const [two, three] = [within(2), within(3)];
  return two > three * 0.75 ? two : three;
}

// the narrowest column with the same number of lines, so no short word ends up alone
function columnOf(name: string, room: number, size: number) {
  const lines = linesAt(name, room / size);
  let across = room;
  while (across > size && linesAt(name, (across - 8) / size) <= lines)
    across -= 8;
  return Math.min(room, Math.round(across * 1.03));
}

export function shortened(text: string, most: number): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  const stop = Math.max(
    ...[". ", "! ", "? "].map((end) => cut.lastIndexOf(end)),
  );
  if (stop > most * 0.5) return cut.slice(0, stop + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.(–—-]+$/, "")}…`;
}

const clamp = (lines: number) =>
  ({ display: "block", lineClamp: lines, overflowWrap: "anywhere" }) as const;

function Words({
  children,
  name,
  about,
  portrait,
  size,
  room,
}: {
  about?: string;
  children: ReactNode;
  name: string;
  portrait?: string;
  room: number;
  size: number;
}) {
  return (
    <div
      style={{
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        fontFamily: "Onest, Symbols",
        fontWeight: 500,
        height: "100%",
        justifyContent: "flex-end",
        padding: EDGE,
        paddingBottom: EDGE - 8,
        width: "100%",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: room }}>
        {portrait ? (
          <img
            alt=""
            height={PORTRAIT}
            src={portrait}
            style={{ borderRadius: 22, marginBottom: 18 }}
            width={PORTRAIT}
          />
        ) : null}
        <div
          style={{
            ...clamp(3),
            fontSize: size,
            fontWeight: 600,
            letterSpacing: "-0.035em",
            lineHeight: 1.03,
            marginLeft: -size * 0.04,
            width: columnOf(name, room, size),
          }}
        >
          {name}
        </div>
        {about ? (
          <div
            style={{
              ...clamp(2),
              color: "rgba(255,255,255,.84)",
              fontSize: ABOUT,
              lineHeight: 1.3,
              marginTop: 20,
              maxWidth: 800,
            }}
          >
            {about}
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}

// near is for an app that writes the description itself beside a small picture
export async function drawLink(
  picture: LinkPicture,
  near = false,
): Promise<Buffer> {
  const byline = near ? BYLINE.near : BYLINE.far;
  const [[semibold, medium, logo, , symbols], covers, maker, own] =
    await Promise.all([
      brand(),
      Promise.all(picture.art.slice(0, MOST).map(see)),
      picture.maker?.portrait ? see(picture.maker.portrait) : undefined,
      picture.portrait ? see(picture.portrait) : undefined,
    ]);
  const { back, room } = await scene({
    adult: picture.adult,
    covers: covers.filter((one) => one !== undefined),
    maker,
    own,
  });
  const name = shortened(
    lettered(picture.name) || picture.name,
    Math.floor((room / (LEAST * 0.54)) * 3 * 0.92),
  );
  const about =
    !near &&
    picture.about &&
    shortened(
      lettered(picture.about),
      Math.floor((Math.min(room, 800) / (ABOUT * 0.53)) * 2 * 0.93),
    );
  const free =
    416 - byline.face - 26 - (about ? 108 : 0) - (own ? PORTRAIT + 18 : 0);
  const size = sizeOf(name, room - 24, free, room > 700 ? 160 : 128);
  const [makerFace, ownFace] = await Promise.all([
    face(maker, byline.face),
    face(own, PORTRAIT),
  ]);
  const words = new ImageResponse(
    <div style={{ display: "flex", height: "100%", width: "100%" }}>
      <img
        alt=""
        height={82}
        src={source(logo, "svg+xml")}
        style={{ left: EDGE - 5, position: "absolute", top: EDGE - 20 }}
        width={244}
      />
      <Words
        about={about || undefined}
        name={name}
        portrait={ownFace}
        room={room}
        size={size}
      >
        {picture.maker || picture.facts ? (
          <div
            style={{
              alignItems: "center",
              display: "flex",
              fontSize: byline.text,
              height: byline.face,
              marginTop: 26,
            }}
          >
            {makerFace ? (
              <img
                alt=""
                height={byline.face}
                src={makerFace}
                style={{ borderRadius: byline.face / 2, marginRight: 16 }}
                width={byline.face}
              />
            ) : null}
            {picture.maker ? (
              <span style={{ ...clamp(1), marginRight: 22 }}>
                {lettered(picture.maker.name) || picture.maker.name}
              </span>
            ) : null}
            {picture.facts?.map((fact) => (
              <span
                key={fact}
                style={{
                  color: "rgba(255,255,255,.68)",
                  flexShrink: 0,
                  marginRight: 22,
                }}
              >
                {fact}
              </span>
            ))}
          </div>
        ) : null}
      </Words>
    </div>,
    {
      ...CARD_SIZE,
      fonts: [
        { name: "Onest", data: semibold, weight: 600 },
        { name: "Onest", data: medium, weight: 500 },
        { name: "Symbols", data: symbols, weight: 600 },
      ],
    },
  );
  const grain = await sharp({
    create: {
      width: WIDE,
      height: TALL,
      channels: 3,
      background: "#808080",
      noise: { type: "gaussian", mean: 128, sigma: 9 },
    },
  })
    .greyscale()
    .png()
    .toBuffer();
  return sharp(back)
    .composite([
      { input: grain, blend: "soft-light" },
      { input: Buffer.from(await words.arrayBuffer()) },
    ])
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4" })
    .toBuffer();
}
