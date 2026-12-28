import type { Browser, BrowserContextOptions, Page } from "playwright-core";

export type Photo = {
  screen: "chat" | "home";
  device: "desktop" | "phone";
  mode: "dark" | "light";
  image: string;
};

export const DEVICES: {
  device: Photo["device"];
  screen: BrowserContextOptions;
}[] = [
  {
    device: "desktop",
    screen: {
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1.5,
    },
  },
  {
    device: "phone",
    screen: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  },
];

export async function shoot(page: Page): Promise<string> {
  const image = await page.screenshot({ type: "webp", quality: 90 });
  return image.toString("base64");
}

// some themes list light colors and still look dark
export async function withoutTwins(
  browser: Browser,
  photos: Photo[],
): Promise<Photo[]> {
  const page = await browser.newPage();
  const alike = (one: string, other: string) =>
    page.evaluate(
      async (images) => {
        const [a, b] = await Promise.all(
          images.map(async (image) => {
            const picture = new Image();
            picture.src = `data:image/webp;base64,${image}`;
            await picture.decode();
            const canvas = new OffscreenCanvas(120, 75);
            const paper = canvas.getContext("2d");
            if (!paper) throw new Error("no canvas");
            paper.filter = "grayscale(1)";
            paper.drawImage(picture, 0, 0, 120, 75);
            return paper.getImageData(0, 0, 120, 75).data;
          }),
        );
        let apart = 0;
        for (let at = 0; at < a.length; at += 4)
          apart += Math.abs(a[at] - b[at]);
        return apart / (a.length / 4) < 10;
      },
      [one, other],
    );
  const kept: Photo[] = [];
  for (const photo of photos) {
    const dark = photos.find(
      (one) =>
        one.mode === "dark" &&
        one.screen === photo.screen &&
        one.device === photo.device,
    );
    if (
      photo.mode === "light" &&
      dark &&
      (await alike(photo.image, dark.image))
    )
      continue;
    kept.push(photo);
  }
  await page.close();
  return kept;
}
