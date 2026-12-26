"use client";

import { Mochiy_Pop_One, Shippori_Mincho_B1 } from "next/font/google";

const mincho = Shippori_Mincho_B1({
  subsets: ["latin"],
  weight: ["400", "700"],
  preload: false,
});
const pop = Mochiy_Pop_One({
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

// their styles alone weigh 100 KB, so only a page that uses one loads this
export function JapaneseFonts() {
  return (
    <style>{`html:root{--font-mincho:${mincho.style.fontFamily};--font-pop:${pop.style.fontFamily}}`}</style>
  );
}
