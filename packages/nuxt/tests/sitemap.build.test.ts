// @vitest-environment node
/**
 * The sitemap recipe of the documentation ("Nuxt: sitemap"), on production builds of
 * `fixtures/sitemap` against this package's `dist/` and `@nuxtjs/sitemap`: three locales, a
 * translated page (`/about`), a page switched off in one locale (`/pricing`, `fr: false`), posts
 * whose slugs differ by locale (`useLocaleParams`), one with a `#` in its slugs (server-rendered builds only), a page the source leaves out (`/contact`), an
 * old URL that redirects (`/old`) and a deleted post the CMS still lists (`gone`). Each sitemap is
 * read whole, as the server answers it or as `nuxt generate` writes it: every URL lists an
 * alternate for each locale the page has, and for no other.
 *
 * - prerendered pages, no sitemap options: Nuxt Sitemap reads the hreflang `useLocaleHead()`
 *   writes into each page (`always` with `nuxt build` and the crawler, `as-needed` with
 *   `nuxt generate`);
 * - server-rendered pages: the source in `server/api/__sitemap__` (`always`, `as-needed`, and
 *   `domains`, where each host lists its own URLs).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { get, request } from "node:http";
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
  "always-source",
  "as-needed-source",
  "domains-source",
] as const;
type Setup = (typeof SETUPS)[number];
const builds = new Map<
  Setup,
  { out: string; port?: number; child?: ChildProcess; output?: string[] }
>();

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

/** Switch the fixture's CMS API off (`true`) or on. */
function setCmsDown(setup: Setup, down: boolean): Promise<void> {
  const { port } = builds.get(setup)!;
  return new Promise((resolve, reject) =>
    request(
      { host: "127.0.0.1", port, method: "POST", path: `/api/cms/posts?down=${down ? 1 : 0}` },
      (response) => response.resume().on("end", resolve),
    )
      .on("error", reject)
      .end(),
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
  const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, url]) => [
    /<loc>([^<]*)<\/loc>/.exec(url!)![1]!,
    [...url!.matchAll(/<xhtml:link rel="alternate" ([^>]*)\/>/g)]
      .map(([, attrs]) => {
        const hreflang = /hreflang="([^"]*)"/.exec(attrs!)![1];
        const href = /href="([^"]*)"/.exec(attrs!)![1];
        return `${hreflang} ${href}`;
      })
      .sort(),
  ]);
  const sitemap = Object.fromEntries(urls);
  // Every URL once: a second <url> with the same <loc> would vanish from the object.
  expect(Object.keys(sitemap), "unique <loc>s").toHaveLength(urls.length);
  return sitemap;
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
    // The source reads its mode at run time (the recipe's constants, by mode).
    const child = spawn(process.execPath, [join(out, ".output/server/index.mjs")], {
      env: { ...env, PORT: String(port), HOST: "127.0.0.1", COMVI_FIXTURE_MODE: mode },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // What the server prints: the source's warnings.
    const output: string[] = [];
    child.stdout!.setEncoding("utf8").on("data", (chunk: string) => output.push(chunk));
    child.stderr!.setEncoding("utf8").on("data", (chunk: string) => output.push(chunk));
    builds.set(setup, { out, port, child, output });
    await vi.waitFor(() => fetch(`http://127.0.0.1:${port}/robots.txt`), {
      timeout: 30_000,
      interval: 100,
    });
  }
}, 900_000);

afterAll(() => {
  for (const { out, child } of builds.values()) {
    child?.kill();
    rmSync(out, { recursive: true, force: true });
  }
  // Nuxt's, jiti's and Nuxt Sitemap's caches, which the build writes next to the fixture's
  // config, and the `dist` link `nuxt generate` leaves there.
  rmSync(join(fixture, "node_modules"), { recursive: true, force: true });
  rmSync(join(fixture, "dist"), { recursive: true, force: true });
});

/** Each URL of a page → the page's alternates. */
const page = (urls: string[], alternates: string[]) =>
  Object.fromEntries(urls.map((url) => [url, alternates]));

// `localePrefix: "always"`. `/pricing` is `false` in `fr`.
const ALWAYS_HOME = page(
  ["https://example.com/en", "https://example.com/de", "https://example.com/fr"],
  [
    "de https://example.com/de",
    "en https://example.com/en",
    "fr https://example.com/fr",
    "x-default https://example.com/en",
  ],
);
const ALWAYS_PAGES = {
  ...ALWAYS_HOME,
  ...page(
    [
      "https://example.com/en/about",
      "https://example.com/de/ueber-uns",
      "https://example.com/fr/a-propos",
    ],
    [
      "de https://example.com/de/ueber-uns",
      "en https://example.com/en/about",
      "fr https://example.com/fr/a-propos",
      "x-default https://example.com/en/about",
    ],
  ),
  ...page(
    ["https://example.com/en/pricing", "https://example.com/de/pricing"],
    [
      "de https://example.com/de/pricing",
      "en https://example.com/en/pricing",
      "x-default https://example.com/en/pricing",
    ],
  ),
  ...page(
    [
      "https://example.com/en/blog/hello",
      "https://example.com/de/artikel/hallo",
      "https://example.com/fr/blog/bonjour",
    ],
    [
      "de https://example.com/de/artikel/hallo",
      "en https://example.com/en/blog/hello",
      "fr https://example.com/fr/blog/bonjour",
      "x-default https://example.com/en/blog/hello",
    ],
  ),
  ...page(
    [
      "https://example.com/en/blog/launch",
      "https://example.com/de/artikel/start",
      "https://example.com/fr/blog/lancement",
    ],
    [
      "de https://example.com/de/artikel/start",
      "en https://example.com/en/blog/launch",
      "fr https://example.com/fr/blog/lancement",
      "x-default https://example.com/en/blog/launch",
    ],
  ),
};
const ALWAYS_CONTACT = page(
  [
    "https://example.com/en/contact",
    "https://example.com/de/contact",
    "https://example.com/fr/contact",
  ],
  [
    "de https://example.com/de/contact",
    "en https://example.com/en/contact",
    "fr https://example.com/fr/contact",
    "x-default https://example.com/en/contact",
  ],
);

// `localePrefix: "as-needed"`.
const AS_NEEDED_PAGES = {
  ...page(
    ["https://example.com/", "https://example.com/de", "https://example.com/fr"],
    [
      "de https://example.com/de",
      "en https://example.com/",
      "fr https://example.com/fr",
      "x-default https://example.com/",
    ],
  ),
  ...page(
    [
      "https://example.com/about",
      "https://example.com/de/ueber-uns",
      "https://example.com/fr/a-propos",
    ],
    [
      "de https://example.com/de/ueber-uns",
      "en https://example.com/about",
      "fr https://example.com/fr/a-propos",
      "x-default https://example.com/about",
    ],
  ),
  ...page(
    ["https://example.com/pricing", "https://example.com/de/pricing"],
    [
      "de https://example.com/de/pricing",
      "en https://example.com/pricing",
      "x-default https://example.com/pricing",
    ],
  ),
  ...page(
    [
      "https://example.com/blog/hello",
      "https://example.com/de/artikel/hallo",
      "https://example.com/fr/blog/bonjour",
    ],
    [
      "de https://example.com/de/artikel/hallo",
      "en https://example.com/blog/hello",
      "fr https://example.com/fr/blog/bonjour",
      "x-default https://example.com/blog/hello",
    ],
  ),
  ...page(
    [
      "https://example.com/blog/launch",
      "https://example.com/de/artikel/start",
      "https://example.com/fr/blog/lancement",
    ],
    [
      "de https://example.com/de/artikel/start",
      "en https://example.com/blog/launch",
      "fr https://example.com/fr/blog/lancement",
      "x-default https://example.com/blog/launch",
    ],
  ),
};
const AS_NEEDED_CONTACT = page(
  [
    "https://example.com/contact",
    "https://example.com/de/contact",
    "https://example.com/fr/contact",
  ],
  [
    "de https://example.com/de/contact",
    "en https://example.com/contact",
    "fr https://example.com/fr/contact",
    "x-default https://example.com/contact",
  ],
);

// The post with a `#` in its slugs: listed by the source only.
const ALWAYS_PRIMER = page(
  [
    "https://example.com/en/blog/c%23-primer",
    "https://example.com/de/artikel/c%23-einstieg",
    "https://example.com/fr/blog/c%23-introduction",
  ],
  [
    "de https://example.com/de/artikel/c%23-einstieg",
    "en https://example.com/en/blog/c%23-primer",
    "fr https://example.com/fr/blog/c%23-introduction",
    "x-default https://example.com/en/blog/c%23-primer",
  ],
);

const AS_NEEDED_PRIMER = page(
  [
    "https://example.com/blog/c%23-primer",
    "https://example.com/de/artikel/c%23-einstieg",
    "https://example.com/fr/blog/c%23-introduction",
  ],
  [
    "de https://example.com/de/artikel/c%23-einstieg",
    "en https://example.com/blog/c%23-primer",
    "fr https://example.com/fr/blog/c%23-introduction",
    "x-default https://example.com/blog/c%23-primer",
  ],
);

// `domains`: `example.com` serves `en` (its default) and `fr`, `example.de` serves `de`.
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
const DOMAINS_PRIMER = [
  "de https://example.de/artikel/c%23-einstieg",
  "en https://example.com/blog/c%23-primer",
  "fr https://example.com/fr/blog/c%23-introduction",
  "x-default https://example.com/blog/c%23-primer",
];
const EXAMPLE_DE = {
  "https://example.de/": DOMAINS_HOME,
  "https://example.de/ueber-uns": DOMAINS_ABOUT,
  "https://example.de/pricing": DOMAINS_PRICING,
  "https://example.de/artikel/hallo": DOMAINS_HELLO,
  "https://example.de/artikel/start": DOMAINS_LAUNCH,
  "https://example.de/artikel/c%23-einstieg": DOMAINS_PRIMER,
};

describe("Nuxt Sitemap with prerendered pages and no options", () => {
  it("localePrefix always, nuxt build with the crawler → every URL of every locale, with the alternates the page has", async () => {
    const sitemap = await sitemapOf("always-build");

    expect(sitemap).toEqual({ ...ALWAYS_PAGES, ...ALWAYS_CONTACT });
  });

  it("localePrefix as-needed, nuxt generate → every URL of every locale, with the alternates the page has", async () => {
    const sitemap = await sitemapOf("as-needed-generate");

    expect(sitemap).toEqual({ ...AS_NEEDED_PAGES, ...AS_NEEDED_CONTACT });
  });
});

describe("Nuxt Sitemap with server-rendered pages and the recipe's source", () => {
  // First, on a cold cache: a good build is cached, and would be served after the CMS fails.
  it("the CMS fails → an empty sitemap, not cached: the next request has every URL", async () => {
    await setCmsDown("as-needed-source", true);
    const failed = await sitemapOf("as-needed-source");
    await setCmsDown("as-needed-source", false);

    const next = await sitemapOf("as-needed-source");

    expect(failed).toEqual({});
    expect(next).toEqual({ ...AS_NEEDED_PAGES, ...AS_NEEDED_PRIMER });
  });

  it("a deleted post and an old URL that redirects → left out, each with a warning on the server", async () => {
    await sitemapOf("as-needed-source");

    const output = builds.get("as-needed-source")!.output!.join("");

    expect(output).toContain("[sitemap] https://example.com/blog/gone answered 404: left out");
    expect(output).toContain("[sitemap] https://example.com/old answered 301: left out");
  });

  it("localePrefix always → every URL of the listed pages, without the redirect, the deleted post or /contact", async () => {
    const sitemap = await sitemapOf("always-source");

    expect(sitemap).toEqual({ ...ALWAYS_PAGES, ...ALWAYS_PRIMER });
  });

  it("localePrefix as-needed → every URL of the listed pages, without the redirect, the deleted post or /contact", async () => {
    const sitemap = await sitemapOf("as-needed-source");

    expect(sitemap).toEqual({ ...AS_NEEDED_PAGES, ...AS_NEEDED_PRIMER });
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
      "https://example.com/blog/c%23-primer": DOMAINS_PRIMER,
      "https://example.com/fr/blog/c%23-introduction": DOMAINS_PRIMER,
    });
  });

  it("domains, Host in mixed case, asked first → the URLs of example.de", async () => {
    const sitemap = await sitemapOf("domains-source", "Example.DE");

    expect(sitemap).toEqual(EXAMPLE_DE);
  });

  it("domains, on example.de → the URLs of de, with alternates on each locale's domain", async () => {
    const sitemap = await sitemapOf("domains-source", "example.de");

    expect(sitemap).toEqual(EXAMPLE_DE);
  });
});
