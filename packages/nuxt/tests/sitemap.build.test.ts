// @vitest-environment node
/**
 * The sitemap recipe of the documentation ("Sitemap with Nuxt Sitemap"), on production builds of
 * `fixtures/sitemap` against this package's `dist/` and `@nuxtjs/sitemap`: three locales, a
 * translated page (`/about`), a page switched off in one locale (`/pricing`, `fr: false`) and
 * posts whose slugs differ by locale (`useLocaleParams`). Each sitemap is read whole, as the
 * server answers it or as `nuxt generate` writes it: every URL lists an alternate for each locale
 * the page has, and for no other.
 *
 * - prerendered pages, no sitemap options: Nuxt Sitemap reads the hreflang `useLocaleHead()`
 *   writes into each page (`always` and `as-needed`);
 * - server-rendered pages: the source in `server/api/__sitemap__` (`as-needed`, and `domains`,
 *   where each host lists its own URLs).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/sitemap", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
const cache = fileURLToPath(new URL("../node_modules/.cache", import.meta.url));
mkdirSync(cache, { recursive: true });

/** `<mode>-<how>`: `build` prerenders through the crawler, `generate` is `nuxt generate`. */
const SETUPS = [
  "always-build",
  "as-needed-generate",
  "as-needed-source",
  "domains-source",
] as const;
type Setup = (typeof SETUPS)[number];
const builds = new Map<Setup, { out: string; port?: number; child?: ChildProcess }>();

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

/** The server's answer to `/sitemap.xml` for `host`. */
function served(port: number, host: string): Promise<{ status?: number; xml: string }> {
  // node:http: `fetch` does not send a `Host` header of the caller's choice.
  return new Promise((resolve, reject) =>
    get({ host: "127.0.0.1", port, path: "/sitemap.xml", headers: { host } }, (response) => {
      let xml = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => (xml += chunk));
      response.on("end", () => resolve({ status: response.statusCode, xml }));
    }).on("error", reject),
  );
}

/** The sitemap of a build, for `host`: each `<loc>` → its alternates, `hreflang href`. */
async function sitemapOf(setup: Setup, host = "example.com"): Promise<Record<string, string[]>> {
  const { out, port } = builds.get(setup)!;
  let xml: string;
  if (port === undefined) {
    xml = readFileSync(join(out, ".output/public/sitemap.xml"), "utf8");
  } else {
    const response = await served(port, host);
    expect(response.status, response.xml).toBe(200);
    xml = response.xml;
  }
  return Object.fromEntries(
    [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, url]) => [
      /<loc>([^<]*)<\/loc>/.exec(url!)![1]!,
      [...url!.matchAll(/<xhtml:link rel="alternate" ([^>]*)\/>/g)]
        .map(([, attrs]) => {
          const hreflang = /hreflang="([^"]*)"/.exec(attrs!)![1];
          const href = /href="([^"]*)"/.exec(attrs!)![1];
          return `${hreflang} ${href}`;
        })
        .sort(),
    ]),
  );
}

beforeAll(async () => {
  // A production build: none of the variables the test runner sets.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(VITEST.*|NODE_ENV|TEST|BASE_URL|MODE|DEV|PROD|SSR)$/.test(name),
    ),
  );
  // One after another: the prerendering builds share Nuxt Sitemap's cache in the fixture.
  for (const setup of SETUPS) {
    const [mode, how] = setup.split(/-(?=[a-z]+$)/) as [string, string];
    const out = mkdtempSync(join(cache, `comvi-sitemap-${setup}-`));
    const command = how === "generate" ? "generate" : "build";
    const build = spawnSync(process.execPath, [nuxi, command, fixture], {
      encoding: "utf8",
      env: {
        ...env,
        COMVI_FIXTURE_OUT: out,
        COMVI_FIXTURE_MODE: mode,
        COMVI_FIXTURE_SITEMAP: how === "source" ? "source" : "prerender",
      },
    });
    if (build.status !== 0)
      throw new Error(
        `nuxi ${command} (${setup}) exited ${build.status}:\n${build.stdout}\n${build.stderr}`,
      );
    if (how === "generate") {
      builds.set(setup, { out });
      continue;
    }
    const port = await freePort();
    const child = spawn(process.execPath, [join(out, ".output/server/index.mjs")], {
      env: { ...env, PORT: String(port), HOST: "127.0.0.1" },
      stdio: "ignore",
    });
    builds.set(setup, { out, port, child });
    await vi.waitFor(() => fetch(`http://127.0.0.1:${port}/robots.txt`), {
      timeout: 30_000,
      interval: 100,
    });
  }
}, 600_000);

afterAll(() => {
  for (const { out, child } of builds.values()) {
    child?.kill();
    rmSync(out, { recursive: true, force: true });
  }
  // Nuxt's, jiti's and Nuxt Sitemap's caches, which the build writes next to the fixture's config.
  rmSync(join(fixture, "node_modules"), { recursive: true, force: true });
});

// The alternates of each page in the fixture, by routing mode. `/pricing` is `false` in `fr`.
const PREFIXED = {
  home: ["de https://example.com/de", "en https://example.com/en", "fr https://example.com/fr"],
  about: [
    "de https://example.com/de/ueber-uns",
    "en https://example.com/en/about",
    "fr https://example.com/fr/a-propos",
  ],
  pricing: ["de https://example.com/de/pricing", "en https://example.com/en/pricing"],
  hello: [
    "de https://example.com/de/artikel/hallo",
    "en https://example.com/en/blog/hello",
    "fr https://example.com/fr/blog/bonjour",
  ],
  launch: [
    "de https://example.com/de/artikel/start",
    "en https://example.com/en/blog/launch",
    "fr https://example.com/fr/blog/lancement",
  ],
};
const xDefault = (alternates: string[], en: string) => [...alternates, `x-default ${en}`].sort();

const ALWAYS = {
  "https://example.com/en": xDefault(PREFIXED.home, "https://example.com/en"),
  "https://example.com/de": xDefault(PREFIXED.home, "https://example.com/en"),
  "https://example.com/fr": xDefault(PREFIXED.home, "https://example.com/en"),
  "https://example.com/en/about": xDefault(PREFIXED.about, "https://example.com/en/about"),
  "https://example.com/de/ueber-uns": xDefault(PREFIXED.about, "https://example.com/en/about"),
  "https://example.com/fr/a-propos": xDefault(PREFIXED.about, "https://example.com/en/about"),
  "https://example.com/en/pricing": xDefault(PREFIXED.pricing, "https://example.com/en/pricing"),
  "https://example.com/de/pricing": xDefault(PREFIXED.pricing, "https://example.com/en/pricing"),
  "https://example.com/en/blog/hello": xDefault(
    PREFIXED.hello,
    "https://example.com/en/blog/hello",
  ),
  "https://example.com/de/artikel/hallo": xDefault(
    PREFIXED.hello,
    "https://example.com/en/blog/hello",
  ),
  "https://example.com/fr/blog/bonjour": xDefault(
    PREFIXED.hello,
    "https://example.com/en/blog/hello",
  ),
  "https://example.com/en/blog/launch": xDefault(
    PREFIXED.launch,
    "https://example.com/en/blog/launch",
  ),
  "https://example.com/de/artikel/start": xDefault(
    PREFIXED.launch,
    "https://example.com/en/blog/launch",
  ),
  "https://example.com/fr/blog/lancement": xDefault(
    PREFIXED.launch,
    "https://example.com/en/blog/launch",
  ),
};

const AS_NEEDED_HOME = [
  "de https://example.com/de",
  "en https://example.com/",
  "fr https://example.com/fr",
  "x-default https://example.com/",
];
const AS_NEEDED_ABOUT = [
  "de https://example.com/de/ueber-uns",
  "en https://example.com/about",
  "fr https://example.com/fr/a-propos",
  "x-default https://example.com/about",
];
const AS_NEEDED_PRICING = [
  "de https://example.com/de/pricing",
  "en https://example.com/pricing",
  "x-default https://example.com/pricing",
];
const AS_NEEDED_HELLO = [
  "de https://example.com/de/artikel/hallo",
  "en https://example.com/blog/hello",
  "fr https://example.com/fr/blog/bonjour",
  "x-default https://example.com/blog/hello",
];
const AS_NEEDED_LAUNCH = [
  "de https://example.com/de/artikel/start",
  "en https://example.com/blog/launch",
  "fr https://example.com/fr/blog/lancement",
  "x-default https://example.com/blog/launch",
];
const AS_NEEDED = {
  "https://example.com/": AS_NEEDED_HOME,
  "https://example.com/de": AS_NEEDED_HOME,
  "https://example.com/fr": AS_NEEDED_HOME,
  "https://example.com/about": AS_NEEDED_ABOUT,
  "https://example.com/de/ueber-uns": AS_NEEDED_ABOUT,
  "https://example.com/fr/a-propos": AS_NEEDED_ABOUT,
  "https://example.com/pricing": AS_NEEDED_PRICING,
  "https://example.com/de/pricing": AS_NEEDED_PRICING,
  "https://example.com/blog/hello": AS_NEEDED_HELLO,
  "https://example.com/de/artikel/hallo": AS_NEEDED_HELLO,
  "https://example.com/fr/blog/bonjour": AS_NEEDED_HELLO,
  "https://example.com/blog/launch": AS_NEEDED_LAUNCH,
  "https://example.com/de/artikel/start": AS_NEEDED_LAUNCH,
  "https://example.com/fr/blog/lancement": AS_NEEDED_LAUNCH,
};

// `example.com` serves `en` (its default) and `fr`, `example.de` serves `de`.
const DOMAINS_HOME = [
  "de https://example.de/",
  "en https://example.com/",
  "fr https://example.com/fr",
  "x-default https://example.com/",
];
const DOMAINS_ABOUT = [
  "de https://example.de/ueber-uns",
  "en https://example.com/about",
  "fr https://example.com/fr/a-propos",
  "x-default https://example.com/about",
];
const DOMAINS_PRICING = [
  "de https://example.de/pricing",
  "en https://example.com/pricing",
  "x-default https://example.com/pricing",
];
const DOMAINS_HELLO = [
  "de https://example.de/artikel/hallo",
  "en https://example.com/blog/hello",
  "fr https://example.com/fr/blog/bonjour",
  "x-default https://example.com/blog/hello",
];
const DOMAINS_LAUNCH = [
  "de https://example.de/artikel/start",
  "en https://example.com/blog/launch",
  "fr https://example.com/fr/blog/lancement",
  "x-default https://example.com/blog/launch",
];

describe("Nuxt Sitemap with prerendered pages and no options", () => {
  it("localePrefix always, nuxt build with the crawler → every URL of every locale, with the alternates the page has", async () => {
    const sitemap = await sitemapOf("always-build");

    expect(sitemap).toEqual(ALWAYS);
  });

  it("localePrefix as-needed, nuxt generate → every URL of every locale, with the alternates the page has", async () => {
    const sitemap = await sitemapOf("as-needed-generate");

    expect(sitemap).toEqual(AS_NEEDED);
  });
});

describe("Nuxt Sitemap with server-rendered pages and the recipe's source", () => {
  it("localePrefix as-needed → every URL of every locale, with the alternates the page has", async () => {
    const sitemap = await sitemapOf("as-needed-source");

    expect(sitemap).toEqual(AS_NEEDED);
  });

  it("domains, on example.com → the URLs of en and fr, with alternates on each locale's domain", async () => {
    const sitemap = await sitemapOf("domains-source", "example.com");

    expect(sitemap).toEqual({
      "https://example.com/": DOMAINS_HOME,
      "https://example.com/fr": DOMAINS_HOME,
      "https://example.com/about": DOMAINS_ABOUT,
      "https://example.com/fr/a-propos": DOMAINS_ABOUT,
      "https://example.com/pricing": DOMAINS_PRICING,
      "https://example.com/blog/hello": DOMAINS_HELLO,
      "https://example.com/fr/blog/bonjour": DOMAINS_HELLO,
      "https://example.com/blog/launch": DOMAINS_LAUNCH,
      "https://example.com/fr/blog/lancement": DOMAINS_LAUNCH,
    });
  });

  it("domains, on example.de → the URLs of de, with alternates on each locale's domain", async () => {
    const sitemap = await sitemapOf("domains-source", "example.de");

    expect(sitemap).toEqual({
      "https://example.de/": DOMAINS_HOME,
      "https://example.de/ueber-uns": DOMAINS_ABOUT,
      "https://example.de/pricing": DOMAINS_PRICING,
      "https://example.de/artikel/hallo": DOMAINS_HELLO,
      "https://example.de/artikel/start": DOMAINS_LAUNCH,
    });
  });
});
