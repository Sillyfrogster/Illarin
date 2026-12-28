import type { Browser } from "playwright-core";
import { version } from "/sillytavern/package.json";
import { DEVICES, type Photo, shoot } from "./camera";
import { whileRunning } from "./running";
import { CHARACTER, face, PERSON, REPLY, TALK } from "./scene";

const SITE = "http://127.0.0.1:7998";

export const sillytavern = {
  version,
  photograph: async (
    theme: Uint8Array,
    browser: Browser,
    folder: string,
  ): Promise<Photo[]> => {
    const config = `${folder}/config.yaml`;
    await Bun.write(config, Bun.file("/sillytavern/default/config.yaml"));
    return whileRunning(
      {
        command: [
          "bun",
          "server.js",
          "--port=7998",
          `--dataRoot=${folder}/data`,
          `--configPath=${config}`,
          "--browserLaunchEnabled=false",
          "--disableCsrf",
        ],
        cwd: "/sillytavern",
        site: SITE,
      },
      () => photograph(theme, browser, `${folder}/data/default-user`),
    );
  },
};

async function photograph(
  file: Uint8Array,
  browser: Browser,
  home: string,
): Promise<Photo[]> {
  const theme = JSON.parse(new TextDecoder().decode(file));
  await addCharacter();
  await wear(theme, home);
  const photos: Photo[] = [];
  for (const one of DEVICES) photos.push(await look(browser, one));
  return photos;
}

// SillyTavern can't save a chat that is open in two places
async function look(
  browser: Browser,
  { device, screen }: (typeof DEVICES)[number],
): Promise<Photo> {
  const context = await browser.newContext({
    ...screen,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(SITE, { waitUntil: "load" });
  await page
    .locator("#preloader")
    .waitFor({ state: "detached", timeout: 30_000 });
  await page.evaluate(
    async ({ name, talk }) => {
      const app = (window as any).SillyTavern.getContext();
      await app.selectCharacterById(
        app.characters.findIndex((one: { name: string }) => one.name === name),
      );
      if (app.chat.length > 1) return;
      for (const line of talk) {
        const message = {
          name: line.name,
          is_user: line.is_user,
          mes: line.content,
          send_date: new Date().toISOString(),
          extra: {},
        };
        app.chat.push(message);
        app.addOneMessage(message);
      }
      await app.saveChat();
    },
    { name: CHARACTER.name, talk: TALK },
  );
  const reply = page.getByText(REPLY);
  await reply.waitFor({ timeout: 25_000 });
  await page.waitForTimeout(800);
  await reply.evaluate((line) =>
    line.closest(".mes")?.scrollIntoView({ block: "start" }),
  );
  await page.evaluate(lookConnected);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const image = await shoot(page);
  await context.close();
  return { screen: "chat", device, mode: "dark", image };
}

// hides the two warnings about no connected model
function lookConnected() {
  document
    .querySelector("#send_textarea")
    ?.setAttribute("placeholder", "Type a message, or /? for help");
  const plug = document.querySelector("#API-status-top");
  if (plug) plug.className = "drawer-icon fa-solid fa-fw fa-plug closedIcon";
}

async function addCharacter() {
  const form = new FormData();
  form.set("ch_name", CHARACTER.name);
  form.set("first_mes", CHARACTER.first_mes);
  form.set("description", CHARACTER.description);
  form.set("avatar", face(CHARACTER.face));
  const made = await fetch(`${SITE}/api/characters/create`, {
    method: "POST",
    body: form,
  });
  if (!made.ok)
    throw new Error(
      `SillyTavern refused the sample character with ${made.status}`,
    );
}

async function wear(theme: Record<string, unknown>, home: string) {
  const { name, ...choices } = theme;
  const settings = await Bun.file(`${home}/settings.json`).json();
  Object.assign(settings, {
    firstRun: false,
    username: PERSON.name,
    user_avatar: "person.jpg",
  });
  Object.assign(settings.power_user, choices, {
    theme: name,
    personas: { "person.jpg": PERSON.name },
  });
  await Bun.write(`${home}/User Avatars/person.jpg`, face(PERSON.face));
  await Bun.write(`${home}/themes/worn.json`, JSON.stringify(theme));
  await Bun.write(`${home}/settings.json`, JSON.stringify(settings));
}
