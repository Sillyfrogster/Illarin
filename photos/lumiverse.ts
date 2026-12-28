import type { Browser } from "playwright-core";
import { version } from "/app/package.json";
import { normalizeTheme } from "/app/src/utils/theme-config.ts";
import { decodeThemePackArchive } from "/app/src/utils/theme-pack.ts";
import { DEVICES, type Photo, shoot, withoutTwins } from "./camera";
import { whileRunning } from "./running";
import { CHARACTER, face, LAST, OTHERS, PERSON, REPLY, TALK } from "./scene";

const SITE = "http://127.0.0.1:7999";
const LOGIN = { username: "sample", password: "sample-password-only" };

export const lumiverse = {
  version,
  photograph: (theme: Uint8Array, browser: Browser, folder: string) =>
    whileRunning(
      {
        command: ["bun", "run", "src/index.ts"],
        cwd: "/app",
        env: {
          PORT: "7999",
          LUMIVERSE_HOST: "127.0.0.1",
          DATA_DIR: folder,
          OWNER_USERNAME: LOGIN.username,
          OWNER_PASSWORD: LOGIN.password,
          LUMIVERSE_SMART_MONITOR: "false",
        },
        site: SITE,
      },
      () => photograph(theme, browser),
    ),
};

async function photograph(theme: Uint8Array, browser: Browser) {
  const read = decodeThemePackArchive(theme);
  if (!read.pack)
    throw new Error(`Lumiverse refused it: ${read.error?.message}`);
  const app = await signIn();
  const chat = await startChat(app);
  const bundleId = await addFiles(app, read.pack);
  const modes: Photo["mode"][] = read.pack.theme?.baseColorsByMode?.light
    ? ["dark", "light"]
    : [read.pack.theme?.mode === "light" ? "light" : "dark"];
  const photos: Photo[] = [];
  for (const mode of modes) {
    await applyTheme(app, read.pack, bundleId, mode);
    const both = await Promise.all(
      DEVICES.map((one) =>
        photographDevice(browser, app.cookie, chat, mode, one),
      ),
    );
    photos.push(...both.flat());
  }
  return withoutTwins(browser, photos);
}

type App = {
  cookie: string;
  call: (method: string, path: string, body?: unknown) => Promise<any>;
};

async function signIn(): Promise<App> {
  let cookie = "";
  const call: App["call"] = async (method, path, body) => {
    const form = body instanceof FormData;
    const answer = await fetch(SITE + path, {
      method,
      headers: {
        origin: SITE,
        cookie,
        ...(body && !form ? { "content-type": "application/json" } : {}),
      },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
    if (!answer.ok)
      throw new Error(
        `Lumiverse answered ${method} ${path} with ${answer.status}`,
      );
    const set = answer.headers.getSetCookie();
    if (set.length) cookie = set.map((one) => one.split(";")[0]).join("; ");
    return answer.json();
  };
  await call("POST", "/api/auth/sign-in/username", LOGIN);
  return { cookie, call };
}

async function startChat({ call }: App): Promise<string> {
  const show = (path: string, name: string) => {
    const form = new FormData();
    form.set("avatar", face(name));
    return call("POST", path, form);
  };
  const person = await call("POST", "/api/v1/personas", {
    name: PERSON.name,
    is_default: true,
  });
  await show(`/api/v1/personas/${person.id}/avatar`, PERSON.face);
  let chat = "";
  for (const { face: picture, ...character } of [...OTHERS, CHARACTER]) {
    const made = await call("POST", "/api/v1/characters", character);
    await show(`/api/v1/characters/${made.id}/avatar`, picture);
    const started = await call("POST", "/api/v1/chats", {
      character_id: made.id,
      persona_id: person.id,
    });
    chat = started.id;
  }
  for (const line of TALK)
    await call("POST", `/api/v1/chats/${chat}/messages`, line);
  return chat;
}

type Pack = NonNullable<ReturnType<typeof decodeThemePackArchive>["pack"]>;

async function addFiles({ call }: App, pack: Pack): Promise<string> {
  const bundleId = crypto.randomUUID();
  for (const asset of pack.assets) {
    const form = new FormData();
    form.set(
      "asset",
      new File(
        [Buffer.from(asset.dataBase64, "base64")],
        asset.originalFilename,
        {
          type: asset.mimeType,
        },
      ),
    );
    form.set("bundle_id", bundleId);
    form.set("slug", asset.slug);
    form.set("tags", JSON.stringify(asset.tags));
    form.set("metadata", JSON.stringify(asset.metadata));
    await call("POST", "/api/v1/theme-assets", form);
  }
  return bundleId;
}

// Lumiverse switches off components with code on import
const withoutCode = (components: Pack["components"]) =>
  Object.fromEntries(
    Object.entries(components).map(([name, one]) => [
      name,
      { ...one, enabled: one.enabled && !one.tsx.trim() },
    ]),
  );

const applyTheme = (
  { call }: App,
  pack: Pack,
  bundleId: string,
  mode: Photo["mode"],
) =>
  call("PUT", "/api/v1/settings", {
    theme: normalizeTheme({ ...pack.theme, mode }),
    customCSS: {
      css: pack.globalCSS,
      enabled: Boolean(pack.globalCSS.trim()),
      revision: Date.now(),
      bundleId,
    },
    componentOverrides: withoutCode(pack.components),
  });

async function photographDevice(
  browser: Browser,
  cookie: string,
  chat: string,
  mode: Photo["mode"],
  { device, screen }: (typeof DEVICES)[number],
): Promise<Photo[]> {
  const context = await browser.newContext({
    ...screen,
    colorScheme: mode,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.addCookies(
    cookie.split("; ").map((one) => {
      const at = one.indexOf("=");
      return { name: one.slice(0, at), value: one.slice(at + 1), url: SITE };
    }),
  );
  const page = await context.newPage();
  const settled = async () => {
    await page
      .waitForLoadState("networkidle", { timeout: 5_000 })
      .catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
  };

  await page.goto(`${SITE}/chat/${chat}`, { waitUntil: "load" });
  await page.getByText(LAST).waitFor({ timeout: 25_000 });
  await settled();
  for (const wait of [700, 300]) {
    await page.getByText(REPLY).evaluate((line) => {
      (line.closest("[data-message-id]") ?? line).scrollIntoView({
        block: "start",
      });
    });
    await page.waitForTimeout(wait);
  }
  const chatImage = await shoot(page);

  await page.goto(SITE, { waitUntil: "load" });
  await settled();
  const homeImage = await shoot(page);
  await context.close();
  return [
    { screen: "chat", device, mode, image: chatImage },
    { screen: "home", device, mode, image: homeImage },
  ];
}
