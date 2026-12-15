// @vitest-environment node
/**
 * `nuxi dev` on a copy of `fixtures/catalogs-dir` (against this package's `dist/`): a catalog
 * edited, added and removed while the server runs reaches the server render and a Nitro route
 * without a restart. The catalogs directory is outside `srcDir`, so the module's own watch
 * entry is what Nuxt sees. Each step waits for the served state, with a deadline, never for a
 * fixed time.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/catalogs-dir", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
// Beside the fixture, so its `../../../dist` is this package's; a dot directory, so neither
// git nor the other suites pick it up, and not under node_modules, which Nuxt does not watch.
const app = mkdtempSync(join(fixture, "..", ".catalogs-dir-dev-"));
const locales = join(app, "i18n/locales");
let server: ChildProcess | undefined;
let base = "";
let log = "";

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

/** GET `path` until `check` holds for its status and body, or fail after `ms`. */
async function until(
  path: string,
  check: (status: number, body: string) => boolean,
  ms = 60_000,
): Promise<{ status: number; body: string }> {
  const deadline = Date.now() + ms;
  let last = { status: 0, body: "" };
  while (Date.now() < deadline) {
    try {
      const response = await fetch(base + path);
      last = { status: response.status, body: await response.text() };
      if (check(last.status, last.body)) return last;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(
    `GET ${path}: last ${last.status} ${last.body.slice(0, 300)}\n--- nuxi dev ---\n${log.slice(-3000)}`,
  );
}

const title = (text: string) => `<h1 data-testid="title">${text}</h1>`;

beforeAll(async () => {
  cpSync(fixture, app, {
    recursive: true,
    filter: (source) => !source.includes("node_modules") && !source.includes(".nuxt"),
  });
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(VITEST.*|NODE_ENV|TEST|BASE_URL|MODE|DEV|PROD|SSR)$/.test(name),
    ),
  );
  // Its own process group: the dev server's workers are stopped with it.
  server = spawn(process.execPath, [nuxi, "dev", app, "--host", "127.0.0.1", "--port", `${port}`], {
    env: { ...env, COMVI_FIXTURE_OUT: app },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout!.on("data", (chunk) => (log += chunk));
  server.stderr!.on("data", (chunk) => (log += chunk));
  await until("/", (status, body) => status === 200 && body.includes(title("Home [en]")), 180_000);
}, 240_000);

afterAll(() => {
  if (server?.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      // already gone
    }
  }
  rmSync(app, { recursive: true, force: true });
});

describe("nuxi dev with comvi.catalogs", () => {
  it("a catalog edited → the page and the Nitro route show the new text", async () => {
    writeFileSync(join(locales, "uk.json"), JSON.stringify({ "home.title": "Home [uk] edited" }));

    const page = await until("/uk", (_s, body) => body.includes(title("Home [uk] edited")));
    const route = await until("/api/title", (_s, body) => body.includes("Home [uk] edited"));

    expect(page.status).toBe(200);
    expect(JSON.parse(route.body)).toEqual({ title: "Home [uk] edited" });
  }, 120_000);

  it("a catalog added → the page loads it", async () => {
    mkdirSync(join(locales, "account"), { recursive: true });
    writeFileSync(
      join(locales, "account/uk.json"),
      JSON.stringify({ "account.title": "Account [uk]" }),
    );

    const page = await until("/uk/account", (_s, body) => body.includes(title("Account [uk]")));

    expect(page.status).toBe(200);
  }, 120_000);

  it("a catalog removed → the page falls back, the Nitro route has no catalog", async () => {
    rmSync(join(locales, "uk.json"));

    const page = await until("/uk", (_s, body) => body.includes(title("Home [en]")));
    const route = await until("/api/title", (status) => status === 500);

    expect(page.status).toBe(200);
    expect(route.status).toBe(500);
  }, 120_000);

  it("the catalog back → the Nitro route loads it again", async () => {
    writeFileSync(join(locales, "uk.json"), JSON.stringify({ "home.title": "Home [uk]" }));

    const route = await until("/api/title", (status) => status === 200);

    expect(JSON.parse(route.body)).toEqual({ title: "Home [uk]" });
  }, 120_000);
});
