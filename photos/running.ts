export async function whileRunning<Result>(
  app: {
    command: string[];
    cwd: string;
    env?: Record<string, string>;
    site: string;
  },
  work: () => Promise<Result>,
): Promise<Result> {
  const server = Bun.spawn(app.command, {
    cwd: app.cwd,
    env: { ...process.env, ...app.env },
    stdout: "ignore",
    stderr: "inherit",
  });
  try {
    await waitForApp(app.site, server);
    return await work();
  } finally {
    server.kill("SIGKILL");
    await server.exited;
  }
}

async function waitForApp(site: string, server: Bun.Subprocess) {
  for (let tries = 0; tries < 240; tries++) {
    if (server.exitCode !== null)
      throw new Error("the app stopped as it started");
    const answer = await fetch(site).catch(() => null);
    if (answer) return;
    await Bun.sleep(250);
  }
  throw new Error("the app did not start");
}
