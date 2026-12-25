import {
  Alegreya,
  Caveat_Brush,
  Chakra_Petch,
  Cormorant_Upright,
  Grenze_Gotisch,
  Mochiy_Pop_One,
  Onest,
  Pixelify_Sans,
  Shippori_Mincho_B1,
  Viaoda_Libre,
  Young_Serif,
} from "next/font/google";

const onest = Onest({ variable: "--font-onest", subsets: ["latin"] });

const storybook = Young_Serif({
  variable: "--font-storybook",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});
const elegant = Cormorant_Upright({
  variable: "--font-elegant",
  subsets: ["latin"],
  weight: "500",
  preload: false,
});
const gothic = Grenze_Gotisch({
  variable: "--font-gothic",
  subsets: ["latin"],
  preload: false,
});
const machine = Chakra_Petch({
  variable: "--font-machine",
  subsets: ["latin"],
  weight: ["400", "600"],
  preload: false,
});
const pixel = Pixelify_Sans({
  variable: "--font-pixel",
  subsets: ["latin"],
  preload: false,
});
const brush = Caveat_Brush({
  variable: "--font-brush",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});
const mincho = Shippori_Mincho_B1({
  variable: "--font-mincho",
  subsets: ["latin"],
  weight: ["400", "700"],
  preload: false,
});
const pop = Mochiy_Pop_One({
  variable: "--font-pop",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

const garden = Viaoda_Libre({
  variable: "--font-garden",
  weight: "400",
  subsets: ["latin", "latin-ext", "vietnamese"],
  display: "block",
  preload: false,
});
const book = Alegreya({
  variable: "--font-book",
  subsets: ["latin", "latin-ext", "cyrillic", "greek", "vietnamese"],
  style: ["normal", "italic"],
  preload: false,
});

export const FONT_VARIABLES = [
  onest,
  storybook,
  elegant,
  gothic,
  machine,
  pixel,
  brush,
  mincho,
  pop,
  garden,
  book,
]
  .map((font) => font.variable)
  .join(" ");
