import { mkdtemp, rm } from "node:fs/promises";
import { chromium } from "playwright-core";
import { lumiverse } from "./lumiverse";
import { sillytavern } from "./sillytavern";

// raising this takes every theme again
const SCENE = 1;
const LONGEST = 150_000;
const SOCKET = process.env.PHOTOS_SOCKET ?? "/run/photos/photos.sock";

const APPS = { lumiverse, sillytavern };
const versions = Object.fromEntries(
  Object.entries(APPS).map(([name, app]) => [name, `${app.version}/${SCENE}`]),
);

async function photograph(app: keyof typeof APPS, theme: Uint8Array) {
  const folder = await mkdtemp("/tmp/theme-");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    return await APPS[app].photograph(theme, browser, folder);
  } finally {
    await browser.close();
    await rm(folder, { recursive: true, force: true });
  }
}

let last: Promise<unknown> = Promise.resolve();

// each app has one fixed port
function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  const mine = last.then(work);
  last = mine.catch(() => {});
  return mine;
}

const tooLong = () =>
  Bun.sleep(LONGEST).then(() => {
    throw new TooLong(`it took longer than ${LONGEST / 1000} seconds`);
  });

class TooLong extends Error {}

// a stuck browser can't be closed
const startAgain = () => setTimeout(() => process.exit(1), 1000);

await rm(SOCKET, { force: true });
Bun.serve({
  unix: SOCKET,
  idleTimeout: 0,
  maxRequestBodySize: 70 * 1024 * 1024,
  routes: {
    "/apps": Response.json(versions),
    "/photos/:app": {
      POST: async (request) => {
        const { app } = request.params;
        if (!(app in APPS)) return new Response("no such app", { status: 404 });
        try {
          const theme = new Uint8Array(await request.arrayBuffer());
          return Response.json(
            await inTurn(() => {
              request.signal.throwIfAborted();
              return Promise.race([
                photograph(app as keyof typeof APPS, theme),
                tooLong(),
              ]);
            }),
          );
        } catch (error) {
          if (error instanceof TooLong) startAgain();
          const [why] = String((error as Error).message).split("\n");
          return new Response(why, { status: 422 });
        }
      },
    },
  },
});
console.log("waiting for themes", versions);
