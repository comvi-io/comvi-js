// @vitest-environment node
/**
 * `routeRules` redirects of old URLs, on production builds of `fixtures/redirect-rules` against
 * this package's `dist/`: from a path under a locale's prefix, from an unprefixed path, from
 * another locale's path of a page, and from a wildcard. Each answers with its own target and
 * status on the Node server and with its own target in the files of `nuxt generate`; Nuxt's
 * record for the redirect gets no locale variants; and in the browser the rules run before the
 * module's own redirects.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/redirect-rules", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
const cache = fileURLToPath(new URL("../node_modules/.cache", import.meta.url));
mkdirSync(cache, { recursive: true });

const to = (target: string, statusCode: number) => ({ redirect: { to: target, statusCode } });

/** With `comvi.pathnames` (`/pricing` is `/de/preise` in German) and without. */
const RULES = {
  map: {
    "/de/pricing": to("/de/preise", 301),
    "/old-pricing": to("/pricing", 301),
    "/preise": to("/de/preise", 302),
    "/archive/**": to("/pricing", 308),
  },
  "no-map": {
    "/de/old": to("/de/pricing", 301),
    "/old-pricing": to("/pricing", 301),
    "/preise": to("/de/pricing", 302),
    "/archive/**": to("/pricing", 308),
  },
  /** None here: a page names its own (`defineRouteRules`). */
  inline: {},
};

const SETUPS = ["map-build", "map-generate", "no-map-build", "inline-build"] as const;
type Setup = (typeof SETUPS)[number];
const outs = new Map<Setup, string>();
const servers = new Map<Setup, { port: number; child: ChildProcess }>();

/** A free TCP port on localhost. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

/** The server's answer for `path`: its status and `Location`. */
async function answer(setup: Setup, path: string) {
  const response = await fetch(`http://127.0.0.1:${servers.get(setup)!.port}${path}`, {
    redirect: "manual",
  });
  await response.arrayBuffer();
  return { status: response.status, location: response.headers.get("location") };
}

/** The file `nuxt generate` wrote for `path`. */
const generated = (path: string) =>
  join(outs.get("map-generate")!, ".output/public", path, "index.html");

beforeAll(async () => {
  // A production build: none of the variables the test runner sets.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(VITEST.*|NODE_ENV|TEST|BASE_URL|MODE|DEV|PROD|SSR)$/.test(name),
    ),
  );
  for (const setup of SETUPS) {
    const [, map, command] = /^(.*)-(build|generate)$/.exec(setup) as unknown as [
      string,
      keyof typeof RULES,
      string,
    ];
    const out = mkdtempSync(join(cache, `comvi-redirect-rules-${setup}-`));
    outs.set(setup, out);
    const build = spawnSync(process.execPath, [nuxi, command, fixture], {
      encoding: "utf8",
      env: {
        ...env,
        COMVI_FIXTURE_OUT: out,
        COMVI_FIXTURE_RULES: JSON.stringify(RULES[map]),
        COMVI_FIXTURE_MAP: map === "map" ? "on" : "off",
        COMVI_FIXTURE_INLINE: map === "inline" ? "1" : "",
      },
    });
    if (build.status !== 0)
      throw new Error(
        `nuxi ${command} (${setup}) exited ${build.status}:\n${build.stdout}\n${build.stderr}`,
      );
    if (command === "generate") continue;
    const port = await freePort();
    const child = spawn(process.execPath, [join(out, ".output/server/index.mjs")], {
      env: { ...env, PORT: String(port), HOST: "127.0.0.1" },
      stdio: "ignore",
    });
    servers.set(setup, { port, child });
    await vi.waitFor(async () => expect((await answer(setup, "/")).status).toBe(200), {
      timeout: 30_000,
      interval: 100,
    });
  }
}, 300_000);

afterAll(() => {
  for (const { child } of servers.values()) child.kill();
  for (const out of outs.values()) rmSync(out, { recursive: true, force: true });
  // What Nuxt writes into the app's own folder (`dist` links to the generated site).
  for (const path of ["node_modules", "dist"])
    rmSync(join(fixture, path), { recursive: true, force: true });
});

describe("the Node server", () => {
  it.each([
    ["map-build", "/de/pricing", 301, "/de/preise"],
    ["map-build", "/old-pricing", 301, "/pricing"],
    ["map-build", "/preise", 302, "/de/preise"],
    ["map-build", "/archive/2019", 308, "/pricing"],
    ["no-map-build", "/de/old", 301, "/de/pricing"],
    ["no-map-build", "/old-pricing", 301, "/pricing"],
    ["no-map-build", "/preise", 302, "/de/pricing"],
    ["no-map-build", "/archive/2019", 308, "/pricing"],
    ["inline-build", "/moved", 307, "/de/pricing"],
  ] as const)("%s: %s → %i to %s", async (setup, path, status, location) => {
    expect(await answer(setup, path)).toEqual({ status, location });
  });

  it.each([
    ["map-build", "/de/old-pricing"],
    ["map-build", "/de/archive/2019"],
    ["no-map-build", "/de/old-pricing"],
    ["no-map-build", "/de/archive/2019"],
  ] as const)(
    "%s: %s, a locale variant of a redirect → 404, no empty page",
    async (setup, path) => {
      expect(await answer(setup, path)).toEqual({ status: 404, location: null });
    },
  );

  it.each([
    ["map-build", "/de/preise"],
    ["no-map-build", "/de/pricing"],
  ] as const)("%s: %s, the target page → 200", async (setup, path) => {
    expect(await answer(setup, path)).toEqual({ status: 200, location: null });
  });
});

describe("nuxt generate", () => {
  it.each([
    ["de/pricing", "/de/preise"],
    ["old-pricing", "/pricing"],
    ["preise", "/de/preise"],
    ["archive/2019", "/pricing"],
  ])("/%s → a file that refreshes to %s", (path, target) => {
    expect(readFileSync(generated(path), "utf8")).toContain(
      `<meta http-equiv="refresh" content="0; url=${target}">`,
    );
  });

  it("/de/old-pricing, a locale variant of a redirect → no file", () => {
    expect(existsSync(generated("de/old-pricing"))).toBe(false);
  });
});

describe("the browser", () => {
  // What the middleware does there: `superseded-navigation.test.ts`, on the real router.
  it.each(SETUPS)("%s: the rules run before the module's own redirects", (setup) => {
    const names: string[] = JSON.parse(
      readFileSync(join(outs.get(setup)!, "middleware.json"), "utf8"),
    );

    expect(names.filter((name) => /^comvi(-start|-route-rules)?$/.test(name))).toEqual([
      "comvi-start",
      "comvi-route-rules",
      "comvi",
    ]);
  });

  it("Nuxt's records for the redirects are marked in the app's routes, its pages are not", () => {
    for (const setup of ["map-build", "no-map-build"] as const) {
      const dir = join(outs.get(setup)!, ".output/public/_nuxt");
      const code = readdirSync(dir)
        .filter((file) => file.endsWith(".js"))
        .map((file) => readFileSync(join(dir, file), "utf8"));
      // one for each rule
      expect(code.join("").match(/comviStub:/g)).toHaveLength(4);
    }
  });
});
