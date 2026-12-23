import "server-only";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Picture } from "./work-view";

export type AppPicture = Picture & {
  screen: string;
  device: "desktop" | "phone";
  mode: "dark" | "light";
};

const FOLDER = "app-pictures";
const NAMED = /^(chat|home)-(desktop|phone)-(dark|light)\.webp$/;
const SIZES = {
  desktop: { width: 2160, height: 1350 },
  phone: { width: 780, height: 1688 },
};

// a work's folder holds one picture per screen, device and mode, with a small copy beside each
export async function appPictures(work: string): Promise<AppPicture[]> {
  const names = await readdir(
    join(process.cwd(), "public", FOLDER, work),
  ).catch(() => []);
  return names.sort().flatMap((file) => {
    const found = file.match(NAMED);
    if (!found) return [];
    const [, screen, device, mode] = found as unknown as [
      string,
      string,
      AppPicture["device"],
      AppPicture["mode"],
    ];
    const id = `${screen}-${device}-${mode}`;
    const url = `/${FOLDER}/${work}/${id}`;
    return [
      {
        id,
        screen,
        device,
        mode,
        url: `${url}.webp`,
        thumb: `${url}.small.webp`,
        expression: false,
        ...SIZES[device],
      },
    ];
  });
}

export async function picturedWorks(): Promise<string[]> {
  return readdir(join(process.cwd(), "public", FOLDER)).catch(() => []);
}
