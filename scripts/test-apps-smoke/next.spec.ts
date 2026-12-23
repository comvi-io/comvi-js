import fs from "node:fs";
import path from "node:path";
import { test as base, expect, type APIRequest, type Page, type Request } from "@playwright/test";
import { expectCanonicalFirstLoad } from "./next-canonical.helpers";

/**
 * Lot 6a scenarios (owner brief 2026-11-06 §8) on a production build of `test-apps/next`
 * (Next 15) and `test-apps/next16` (Next 16), run by `run.mjs` after its HTTP checks. The
 * catalogs come from the mock of `catalog-mock.mjs`, which the tests steer per (locale,
 * namespace) pair: a held request, a failed one, and the log of who asked for what. Every wait
 * is on a concrete state (a held request, a text, the hydration marker), never on time. Every
 * test fails on its own on a `console.error`, an uncaught error or a hydration warning.
 */

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — run this through \`pnpm test-apps:smoke\`.`);
  return value;
};
const MOCK = env("E2E_MOCK_URL");
const APP_DIR = env("E2E_APP_DIR");
const LOCALES = env("E2E_LOCALES_DIR");

type Entry = { pair: string; from: "server" | "browser"; status: number };
const mock = {
  mode: (m: { hold?: string[]; fail?: string[] }) =>
    fetch(`${MOCK}/__mode`, { method: "POST", body: JSON.stringify(m) }),
  release: (pair: string) =>
    fetch(`${MOCK}/__release`, { method: "POST", body: JSON.stringify({ pair }) }),
  reset: () => fetch(`${MOCK}/__reset`, { method: "POST" }),
  log: async (): Promise<Entry[]> => (await fetch(`${MOCK}/__log`)).json(),
  held: async (): Promise<string[]> => (await fetch(`${MOCK}/__held`)).json(),
};
const catalog = (locale: string, ns = "default"): Record<string, string> =>
  JSON.parse(
    fs.readFileSync(
      path.join(LOCALES, ns === "default" ? `${locale}.json` : `${ns}/${locale}.json`),
      "utf8",
    ),
  );

const test = base.extend<{ errors: string[] }>({
  // Browser time zone UTC; the server formats in Pacific/Kiritimati (UTC+14).
  context: async ({ browser }, use) => {
    const context = await browser.newContext({ timezoneId: "UTC", locale: "en-US" });
    await use(context);
    await context.close();
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      // Next 16's optimistic routing guesses the segments of an as-needed URL the middleware
      // rewrites (`/sc` is `/en/sc`) and its segment prefetch answers 404: a console line of
      // Next's own, with no effect on the navigation. A missing page answers 404 at `/_tree`,
      // and a document or a navigation carries no segment header, so those still fail here.
      const guessed = new Set<string>();
      const missed: string[] = [];
      page.on("response", (r) => {
        const segment = r.request().headers()["next-router-segment-prefetch"];
        if (r.status() === 404 && segment && segment !== "/_tree") guessed.add(r.url());
      });
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        if (/status of 404/.test(m.text())) missed.push(m.location().url);
        errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await mock.reset();
      await use(errors);
      // A scenario may have removed lines from `errors`: drop as many 404 lines as were Next's.
      let own = missed.filter((url) => guessed.has(url)).length;
      const seen = errors.filter((e) => !(/status of 404/.test(e) && own-- > 0));
      if (seen.length > 0) seen.push(`404 lines came from: ${missed.join(", ")}`);
      expect(seen, "console errors, uncaught errors or hydration warnings").toEqual([]);
    },
    { auto: true },
  ],
});

const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);
const text = (page: Page, id: string) => page.getByTestId(id);
/** The markup of `html` without scripts: what is on screen before JavaScript runs. */
const markup = (html: string) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
const testText = (html: string, id: string) =>
  new RegExp(`data-testid="${id}"[^>]*>([^<]*)`).exec(markup(html))?.[1];
const browserAsked = async () => (await mock.log()).filter((e) => e.from === "browser");

/**
 * An error a scenario saw on Next's error page, by its digest: the runner finds the same digest
 * under `message` in the server's log (`server-errors.json`, appended per scenario).
 */
const seenError = (digest: string, message: string) => {
  const file = path.join(env("E2E_OUTPUT_DIR"), "server-errors.json");
  const seen = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
  fs.writeFileSync(file, JSON.stringify([...seen, { digest, message }]));
};

const UK = catalog("uk");
const UK_ADMIN = catalog("uk", "admin");
const EN_ADMIN = catalog("en", "admin");
const DE_ADMIN = catalog("de", "admin");

test("1: Server and Client Components: text, param, plural, nested rich text, formatting", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/uk")).text();
  for (const side of ["server", "client"]) {
    expect(testText(html, `${side}-title`)).toBe(UK["home.title"]);
    expect(testText(html, `${side}-param`)).toBe(UK["home.intro"].replace("{name}", "Ada"));
    expect(testText(html, `${side}-plural`)).toMatch(/^2 /);
    expect(testText(html, `${side}-number`)).toMatch(/^1\s234,5$/);
    // Nested rich text: <link><bold>…</bold></link> → <a><b>…</b></a>.
    expect(markup(html)).toMatch(
      new RegExp(
        `data-testid="${side}-rich">[^<]*<a href="https://comvi.io/docs"><b>[^<]+</b></a>`,
      ),
    );
  }
  expect(testText(html, "server-plural")).toBe(testText(html, "client-plural"));
  await page.goto("/uk");
  await hydrated(page);
  for (const id of ["title", "param", "plural", "number", "rich"])
    await expect(text(page, `client-${id}`)).toHaveText(
      (await text(page, `server-${id}`).textContent())!,
    );
  await expect(text(page, "client-rich").locator("a > b")).toHaveCount(1);
});

test("2: a slow server load is in the server HTML; hydration requests nothing", async ({
  page,
  request,
}) => {
  await mock.mode({ hold: ["uk:admin"] });
  let settled = false;
  const response = request.get("/uk/admin").then((r) => ((settled = true), r));
  await expect.poll(mock.held).toContain("uk:admin");
  expect(settled, "the response waits for the held catalog").toBe(false);
  await mock.release("uk:admin");
  const html = await (await response).text();
  expect(testText(html, "admin-server")).toBe(UK_ADMIN["dashboard"]);
  expect(testText(html, "admin-title")).toBe(UK_ADMIN["welcome_admin"]);

  await mock.mode({});
  await page.goto("/uk/admin");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(text(page, "admin-title")).toHaveText(UK_ADMIN["welcome_admin"]);
  await expect(text(page, "admin-client")).toHaveAttribute("data-loading", "false");
  expect(await browserAsked()).toEqual([]);
});

test("3: a failed catalog renders the fallback on both sides, stays failed, and retries", async ({
  page,
  request,
}) => {
  await mock.mode({ fail: ["uk:admin"] });
  const html = await (await request.get("/uk/admin")).text();
  expect(testText(html, "admin-server")).toBe(EN_ADMIN["dashboard"]);
  expect(testText(html, "admin-title")).toBe(EN_ADMIN["welcome_admin"]);

  await page.goto("/uk/admin");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(text(page, "admin-title")).toHaveText(EN_ADMIN["welcome_admin"]);
  await expect(text(page, "admin-client")).toHaveAttribute("data-loading", "false");
  // null is kept: the browser (which has a loader) does not ask for the failed pair.
  expect(await browserAsked()).toEqual([]);

  // Explicit retry through the browser loader: one request, then Ukrainian.
  await mock.mode({});
  await text(page, "retry-load").click();
  await expect(text(page, "admin-title")).toHaveText(UK_ADMIN["welcome_admin"]);
  expect((await browserAsked()).map((e) => e.pair)).toEqual(["uk:admin"]);

  // Explicit retry through the server: router.refresh() renders the route again.
  await mock.reset();
  await mock.mode({ fail: ["uk:admin"] });
  await page.goto("/uk/admin");
  await hydrated(page);
  await expect(text(page, "admin-title")).toHaveText(EN_ADMIN["welcome_admin"]);
  await mock.mode({});
  await text(page, "retry-refresh").click();
  await expect(text(page, "admin-title")).toHaveText(UK_ADMIN["welcome_admin"]);
  const log = await mock.log();
  expect(log.filter((e) => e.pair === "uk:admin" && e.status === 200).map((e) => e.from)).toEqual([
    "server",
  ]);
  expect(log.filter((e) => e.from === "browser")).toEqual([]);
});

test("3d: one server render asks the source once per pair, however many getI18n() calls (the layout's and the page's) share it", async ({
  request,
}) => {
  await mock.reset();
  const r = await request.get("/uk/admin");
  expect(r.status()).toBe(200);
  const asked = (await mock.log()).filter((e) => e.from === "server").map((e) => e.pair);
  // the layout and the page both need uk's default namespace
  expect(asked).toContain("uk:default");
  expect(asked.filter((p, i) => asked.indexOf(p) !== i)).toEqual([]);
});

test("3b: a catalog that loaded fails on router.refresh(): a joined provider's null keeps the client's catalog, its state kept", async ({
  page,
}) => {
  await page.goto("/uk/admin");
  await hydrated(page);
  await expect(text(page, "admin-title")).toHaveText(UK_ADMIN["welcome_admin"]);
  await text(page, "admin-count").click();
  await expect(text(page, "admin-count")).toHaveText("1");
  await mock.mode({ fail: ["uk:admin"] });
  await text(page, "retry-refresh").click();
  // The server renders its fallback; the page's provider JOINS the layout's instance, and a
  // joined provider's `null` slot does not remove a catalog the instance has (lot 0d, rule 9).
  await expect(text(page, "admin-server")).toHaveText(EN_ADMIN["dashboard"]);
  await expect(text(page, "admin-title")).toHaveText(UK_ADMIN["welcome_admin"]);
  // The same mount: no remount lost the counter.
  await expect(text(page, "admin-count")).toHaveText("1");
  await page.waitForLoadState("networkidle");
  await expect(text(page, "admin-client")).toHaveAttribute("data-loading", "false");
  expect(await browserAsked()).toEqual([]);
});

test("3c: a namespace a later payload brings as failed is not asked for by the browser loader", async ({
  page,
}) => {
  await page.goto("/uk/later");
  await hydrated(page);
  await expect(text(page, "later-title")).toHaveText(UK["home.title"]);
  await text(page, "later-count").click();
  await mock.mode({ fail: ["uk:admin"] });
  await text(page, "later-more").click();
  await expect(text(page, "later-admin")).toHaveText(EN_ADMIN["welcome_admin"]);
  await expect(text(page, "later-count")).toHaveText("1");
  await page.waitForLoadState("networkidle");
  await expect(text(page, "later-admin")).toHaveAttribute("data-loading", "false");
  expect(await browserAsked()).toEqual([]);
});

for (const first of ["de", "uk"] as const) {
  test(`4: two parallel requests in uk and de, ${first} answered first, each in its own locale`, async ({
    request,
  }) => {
    await mock.mode({ hold: ["uk:admin", "de:admin"] });
    const uk = request.get("/uk/admin").then((r) => r.text());
    const de = request.get("/de/admin").then((r) => r.text());
    await expect.poll(async () => (await mock.held()).sort()).toEqual(["de:admin", "uk:admin"]);
    await mock.release(`${first}:admin`);
    const firstHtml = await (first === "de" ? de : uk);
    await mock.release(`${first === "de" ? "uk" : "de"}:admin`);
    const [ukHtml, deHtml] = await Promise.all([uk, de]);
    expect(firstHtml).toBe(first === "de" ? deHtml : ukHtml);
    expect(ukHtml).toMatch(/<html lang="uk"/);
    expect(deHtml).toMatch(/<html lang="de"/);
    expect(testText(ukHtml, "admin-title")).toBe(UK_ADMIN["welcome_admin"]);
    expect(testText(deHtml, "admin-title")).toBe(DE_ADMIN["welcome_admin"]);
    expect(testText(ukHtml, "nav-locale")).toBe("uk");
    expect(testText(deHtml, "nav-locale")).toBe("de");
  });
}

test("5: client navigation, a locale change and two quick switches: the older one never lands", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await expect(text(page, "admin-title")).toHaveText(EN_ADMIN["welcome_admin"]);
  // Every text the admin title shows from here on, in order.
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
    const read = () => {
      const t = document.querySelector('[data-testid="admin-title"]')?.textContent;
      if (t && t !== seen[seen.length - 1]) seen.push(t);
    };
    new MutationObserver(read).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await mock.mode({ hold: ["uk:admin"] });
  await text(page, "switch-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  await text(page, "switch-de").click();
  await expect(text(page, "admin-title")).toHaveText(DE_ADMIN["welcome_admin"]);
  await expect(text(page, "nav-locale")).toHaveText("de");
  await mock.release("uk:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(text(page, "admin-title")).toHaveText(DE_ADMIN["welcome_admin"]);
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen).not.toContain(UK_ADMIN["welcome_admin"]);
  expect(page.url()).toMatch(/\/de\/admin$/);
});

test("6: from the admin page to the home page, then a locale switch: admin is not loaded", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await expect(text(page, "admin-title")).toHaveText(EN_ADMIN["welcome_admin"]);
  await text(page, "nav-home").click();
  await expect(text(page, "server-title")).toHaveText(catalog("en")["home.title"]);
  await mock.reset();
  await text(page, "switch-uk").click();
  await expect(text(page, "server-title")).toHaveText(UK["home.title"]);
  await expect(text(page, "client-title")).toHaveText(UK["home.title"]);
  await page.waitForLoadState("networkidle");
  expect((await mock.log()).filter((e) => e.pair.endsWith(":admin"))).toEqual([]);
});

test("7: a per-call locale, the time zone and the server's clock keep the first render", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/uk")).text();
  // 2026-01-01 23:30 UTC in Pacific/Kiritimati (the server's zone) is 2 January, 13:30.
  expect(testText(html, "server-date")).toMatch(/13:30/);
  expect(testText(html, "client-date")).toBe(testText(html, "server-date"));
  expect(testText(html, "client-per-call")).toBe(catalog("en")["nav.home"]);
  await page.goto("/uk");
  await hydrated(page);
  // The browser is in UTC: the payload's zone wins, the hydration changes nothing.
  for (const id of ["client-date", "client-relative", "client-per-call"])
    await expect(text(page, id)).toHaveText(testText(html, id)!);
});

test("8: the static page is prerendered, the dynamic one renders per request", async ({
  request,
}) => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(APP_DIR, ".next/prerender-manifest.json"), "utf8"),
  ) as { routes: Record<string, unknown> };
  for (const locale of ["en", "uk", "de", "ar"]) {
    expect(Object.keys(manifest.routes)).toContain(`/${locale}`);
    expect(Object.keys(manifest.routes)).not.toContain(`/${locale}/admin`);
  }
  // A static page asks the catalog source for nothing at request time.
  await request.get("/uk");
  expect(await mock.log()).toEqual([]);
  await request.get("/uk/admin");
  expect((await mock.log()).map((e) => e.pair)).toContain("uk:admin");
});

test("10: the client bundle carries no server code and no server secret", async () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (e.name.endsWith(".js")) files.push(path.join(dir, e.name));
  };
  walk(path.join(APP_DIR, ".next/static"));
  const client = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  // Positive control: the client graph is there (the browser loader's public source).
  expect(client).toContain(MOCK);
  for (const secret of [
    "comvi-e2e-server-secret-5d1c9f", // the server loader's credential
    "COMVI_E2E_CATALOGS", // the server-only env name
    "x-comvi-locale", // createGetI18n's request read
    "node:http",
    "getAlternates: unknown locale", // the root's getAlternates, server-only by use
  ])
    expect(client.includes(secret), `${secret} in a client chunk`).toBe(false);
});

test("10b: the server provider hands the browser data only: the payload and the defined settings", async ({
  request,
}) => {
  for (const path of ["/uk", "/uk/admin"]) {
    const html = await (await request.get(path)).text();
    let flight = "";
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g))
      flight += JSON.parse(m[1]) as string;
    // Every provider of the page: its `settings` are exactly the instance's fallbackLocale.
    const options = [...flight.matchAll(/"settings":(\{[^{}]*\})/g)].map((m) => JSON.parse(m[1]));
    expect(options.length, `${path}: providers in the RSC payload`).toBe(path === "/uk" ? 1 : 2);
    for (const o of options) expect(o).toEqual({ fallbackLocale: "en" });
    expect(flight).toContain('"payload":{"locale":"uk"');
    for (const name of [
      'Pacific/Kiritimati","locales',
      "comvi-e2e-server-secret",
      '"loader"',
      '"onError"',
    ])
      expect(flight.includes(name), `${name} in the RSC payload of ${path}`).toBe(false);
  }
});

const SITE = "https://example.com";
/** The `<link>` tags of `html` as attribute maps, names lower-cased: React writes `hrefLang` and self-closes. */
const linkTags = (html: string) =>
  [...markup(html).matchAll(/<link\b([^>]*)>/gi)].map((tag) => {
    const attrs: Record<string, string> = {};
    for (const a of tag[1].matchAll(/([^\s=/"']+)\s*=\s*"([^"]*)"/g))
      attrs[a[1].toLowerCase()] = a[2];
    return attrs;
  });
const seoLinks = (html: string) => {
  const tags = linkTags(html);
  return {
    canonical: tags.filter((t) => t.rel === "canonical").map((t) => t.href),
    alternates: tags
      .filter((t) => t.rel === "alternate" && "hreflang" in t)
      .map((t) => [t.hreflang, t.href] as const),
  };
};
/** What every page of the stand lists: one hreflang per locale and x-default, the default's URL. */
const hreflangs = (href: string) => {
  const of = (prefix: string) => `${SITE}${prefix}${href === "/" ? "" : href}`;
  return [
    ["en", of("")],
    ...["de", "fr", "es", "uk", "ar"].map((l) => [l, of(`/${l}`)] as const),
    ["x-default", of("")],
  ].sort();
};
const expectSeo = (html: string, canonical: string, href: string) => {
  const { canonical: found, alternates } = seoLinks(html);
  expect(found, "exactly one canonical").toEqual([canonical]);
  expect([...alternates].sort(), "one hreflang per locale and x-default, no more").toEqual(
    hreflangs(href),
  );
};

/**
 * A GET in a request context of its own, so no cookie of an earlier response rides along (the
 * middleware's locale cookie would redirect `/admin`); redirects are not followed.
 */
const isolatedGet =
  (playwright: { request: APIRequest }, baseURL: string) =>
  async (path: string, headers: Record<string, string> = {}) => {
    const context = await playwright.request.newContext({ baseURL });
    try {
      const response = await context.get(path, { headers, maxRedirects: 0 });
      return {
        status: response.status(),
        location: response.headers()["location"],
        text: await response.text(),
      };
    } finally {
      await context.dispose();
    }
  };

/**
 * `GET /uk/slow-meta` read as a stream, split at `</head>`. Its metadata waits on the `uk:seo`
 * pair, held here. `release: "after-head"` lets it go only once `</head>` has arrived, so the
 * shell provably went out while the metadata was pending (a client Next does not stream to
 * never gets that far and the poll fails); `"when-asked"` lets it go as soon as it is asked for.
 */
const slowMetaHtml = async (
  base: string,
  headers: Record<string, string>,
  release: "after-head" | "when-asked",
) => {
  await mock.mode({ hold: ["uk:seo"] });
  let html = "";
  // Started before the request: for a bot, Next sends no byte until the metadata resolved.
  const released = (async () => {
    await expect.poll(mock.held).toContain("uk:seo");
    if (release === "after-head") await expect.poll(() => html.includes("</head>")).toBe(true);
    await mock.release("uk:seo");
  })();
  const response = await fetch(`${base}/uk/slow-meta`, { headers });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  await released;
  await mock.mode({});
  expect(html).toContain("</head>");
  const at = html.indexOf("</head>");
  return { head: html.slice(0, at), body: html.slice(at) };
};

/**
 * Did the document survive? A marker on `window` (a full navigation replaces the window) and
 * Playwright's count of main-frame `load` events (a full navigation fires another one).
 */
const watchDocument = async (page: Page) => {
  let loads = 0;
  page.on("load", () => (loads += 1));
  await page.evaluate(() => ((window as unknown as { __b8: string }).__b8 = "same document"));
  return async () => ({
    marker: await page.evaluate(() => (window as unknown as { __b8?: string }).__b8 ?? null),
    loads,
  });
};
const SAME_DOCUMENT = { marker: "same document", loads: 0 };

test("11: SEO: canonical, hreflang alternates and x-default on the server render; they follow a switch", async ({
  page,
  playwright,
  baseURL,
}) => {
  const get = isolatedGet(playwright, baseURL!);
  // 1–2: a dynamic page in a non-default locale.
  expectSeo((await get("/uk/admin")).text, `${SITE}/uk/admin`, "/admin");
  // 3: the default locale, no prefix.
  expectSeo((await get("/admin")).text, `${SITE}/admin`, "/admin");
  // 4: the static page; scenario 8 proves it is still in prerender-manifest.json.
  expectSeo((await get("/uk")).text, `${SITE}/uk`, "/");
  // 5: a bot without JavaScript gets every tag before </head>, not streamed into <body>.
  const { text: bot } = await get("/uk/admin", { "user-agent": "facebookexternalhit/1.1" });
  expect(bot).toContain("</head>");
  expectSeo(bot.slice(0, bot.indexOf("</head>")), `${SITE}/uk/admin`, "/admin");
  // 5, where it can fail: /slow-meta's metadata resolves only after the page shell. An ordinary
  // client gets </head> first and the tags streamed into <body>; the bot gets them in <head>.
  const ordinary = await slowMetaHtml(baseURL!, {}, "after-head");
  expect(seoLinks(ordinary.head), "nothing in <head> for an ordinary client").toEqual({
    canonical: [],
    alternates: [],
  });
  expectSeo(ordinary.body, `${SITE}/uk/slow-meta`, "/slow-meta");
  const slowBot = await slowMetaHtml(
    baseURL!,
    { "user-agent": "facebookexternalhit/1.1" },
    "when-asked",
  );
  expectSeo(slowBot.head, `${SITE}/uk/slow-meta`, "/slow-meta");
  expect(seoLinks(slowBot.body), "nothing streamed after </head> for the bot").toEqual({
    canonical: [],
    alternates: [],
  });

  // 6: a client switch replaces the tags, without a full reload in between.
  await page.goto("/uk/admin");
  await hydrated(page);
  const documentState = await watchDocument(page);
  const head = async () => seoLinks(await page.content());
  await text(page, "switch-de").click();
  await expect(page).toHaveURL(/\/de\/admin$/);
  await expect.poll(async () => (await head()).canonical).toEqual([`${SITE}/de/admin`]);
  expect(await documentState(), "no full reload on the switch to de").toEqual(SAME_DOCUMENT);
  await text(page, "switch-en").click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/admin$/);
  await expect.poll(async () => (await head()).canonical).toEqual([`${SITE}/admin`]);
  expect(await documentState(), "no full reload on the switch to en").toEqual(SAME_DOCUMENT);
  expect([...(await head()).alternates].sort()).toEqual(hreflangs("/admin"));
  await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(7);
  await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
    "href",
    `${SITE}/admin`,
  );
});

test("11c: the default locale's unprefixed URL is the default locale, preference or not (redirectOn: root); / follows the preference", async ({
  playwright,
  baseURL,
}) => {
  const get = isolatedGet(playwright, baseURL!);
  const plain = await get("/admin");
  expect(plain.status).toBe(200);
  expect(plain.text).toMatch(/<html lang="en"/);
  expect(seoLinks(plain.text).canonical).toEqual([`${SITE}/admin`]);

  // Routing contract 2.4: an unprefixed path other than `/` names the default locale.
  const preferring = await get("/admin", { cookie: "comvi_locale=uk" });
  expect(preferring.status).toBe(200);
  expect(preferring.text).toMatch(/<html lang="en"/);

  const root = await get("/", { cookie: "comvi_locale=uk" });
  expect(root.status).toBe(307);
  expect(root.location).toMatch(/^(https?:\/\/[^/]+)?\/uk$/);

  const target = await get("/uk/admin", { cookie: "comvi_locale=uk" });
  expect(target.status).toBe(200);
  const languages = new Map(seoLinks(target.text).alternates);
  expect(languages.get("en")).toBe(`${SITE}/admin`);
  expect(languages.get("x-default")).toBe(`${SITE}/admin`);
});

test("11d: readable slugs: the canonical path redirects (307) to the encoded slug, which answers in its locale", async ({
  playwright,
  baseURL,
}) => {
  const get = isolatedGet(playwright, baseURL!);
  const UK_SLUG = "/uk/%D0%BF%D1%96%D0%B7%D0%BD%D1%96%D1%88%D0%B5";
  const canonical = await get("/uk/later");
  expect(canonical.status).toBe(307);
  expect(canonical.location).toMatch(new RegExp(`^(https?://[^/]+)?${UK_SLUG}$`));
  const slug = await get(UK_SLUG);
  expect(slug.status).toBe(200);
  expect(slug.text).toMatch(/<html lang="uk"/);
  const umlaut = await get("/de/sp%C3%A4ter");
  expect(umlaut.status).toBe(200);
  expect(umlaut.text).toMatch(/<html lang="de"/);
});

test("11e: a plain next/link to another locale's prefixed URL records it; back and forward record theirs", async ({
  page,
}) => {
  const cookie = async () =>
    (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
  await page.goto("/uk/admin");
  await hydrated(page);
  await expect.poll(cookie).toBe("uk");
  // The [locale] layout remounts on a locale change: the provider's memory must survive it.
  await text(page, "raw-de-admin").click();
  await expect(page).toHaveURL(/\/de\/admin$/);
  await expect(text(page, "nav-locale")).toHaveText("de");
  await expect.poll(cookie).toBe("de");
  await page.goBack();
  await expect(page).toHaveURL(/\/uk\/admin$/);
  await expect(text(page, "nav-locale")).toHaveText("uk");
  await expect.poll(cookie).toBe("uk");
  await page.goForward();
  await expect(page).toHaveURL(/\/de\/admin$/);
  await expect(text(page, "nav-locale")).toHaveText("de");
  await expect.poll(cookie).toBe("de");
});

test("11h: back and forward to the default locale's unprefixed URL, where a switch to it landed, record it", async ({
  page,
}) => {
  const cookie = async () =>
    (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
  const at = async (url: RegExp, locale: string) => {
    await expect(page).toHaveURL(url);
    await expect(text(page, "nav-locale")).toHaveText(locale);
    await expect.poll(cookie).toBe(locale);
  };
  await page.goto("/uk/admin");
  await hydrated(page);
  await text(page, "switch-de").click();
  await at(/\/de\/admin$/, "de");
  await text(page, "switch-en").click();
  await at(/\/admin$/, "en");
  await page.goBack();
  await at(/\/de\/admin$/, "de");
  await page.goForward();
  await at(/:\d+\/admin$/, "en");
  // A new visit to / follows the cookie: English, no redirect to /de.
  await page.goto("/");
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("11f: the client's cookie rule: a plain link to a page without a German URL keeps de; a switch on that page records", async ({
  page,
}) => {
  const cookie = async () =>
    (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
  await page.goto("/de/p/about");
  await hydrated(page);
  await expect.poll(cookie).toBe("de");
  // A soft navigation to /p/only in French, which has no German URL: de stays.
  await text(page, "raw-fr-only").click();
  await expect(page).toHaveURL(/\/fr\/p\/seulement$/);
  await expect(text(page, "nav-locale")).toHaveText("fr");
  await expect.poll(() => markerOn(page)).toEqual({ page: "/p/only", params: {} });
  expect(await cookie()).toBe("de");
  // The switch on that page: the same page in another locale records it.
  await text(page, "switch-en").click();
  await expect(text(page, "nav-locale")).toHaveText("en");
  await expect.poll(() => markerOn(page)).toEqual({ page: "/p/only", params: {} });
  await expect.poll(cookie).toBe("en");
});

test("11g: a page with translated slugs and no German URL: its switch to the translated URL records, a de cookie otherwise stays", async ({
  page,
}) => {
  const cookie = async () =>
    (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
  await page.goto("/de/p/about");
  await hydrated(page);
  await expect.poll(cookie).toBe("de");
  await page.goto("/p/story/hello");
  await hydrated(page);
  await expect
    .poll(() => markerOn(page))
    .toEqual({ page: "/p/story/[slug]", params: { slug: "hello" } });
  expect(await cookie()).toBe("de");
  // The switcher of <LocaleParams>: /fr/p/story/bonjour is the same story in French.
  await expect(text(page, "sls-fr")).toHaveAttribute("href", "/fr/p/story/bonjour");
  await text(page, "sls-fr").click();
  await expect(page).toHaveURL(/\/fr\/p\/story\/bonjour$/);
  await expect(text(page, "nav-locale")).toHaveText("fr");
  await expect.poll(cookie).toBe("fr");
});

test("11b: the no-reload check of scenario 11 fails on a full reload or a full navigation", async ({
  page,
}) => {
  await page.goto("/uk/admin");
  await hydrated(page);
  const reload = await watchDocument(page);
  await page.reload();
  await hydrated(page);
  await expect.poll(reload).toEqual({ marker: null, loads: 1 });

  const assign = await watchDocument(page);
  await page.evaluate(() => location.assign("/de/admin"));
  await expect(page).toHaveURL(/\/de\/admin$/);
  await hydrated(page);
  await expect.poll(assign).toEqual({ marker: null, loads: 1 });
});

/**
 * Lot B-Next item 6 and its fix round: localized pathnames (`app/[locale]/p`, and the root
 * catch-all `app/[locale]/[...slug]`, deliberately NOT listed in `pathnames`). Each page
 * renders its `pathnames` key (`data-page`) and its params as JSON (design note F.2).
 * Asserted for each case, on direct entry (redirects walked one by one) and on client
 * navigation (a `<Link>` with the canonical href): the marker, the params, the canonical and
 * the hreflang tags, the final status and the number of redirects.
 *
 * Params are compared RAW, as the page received them (fix round C7): Next 15 and 16 hand a
 * page its params percent-encoded, hex upper-cased (`%C3%BC`, `a%2Fb`, `%20`), `+` as is
 * (probe F.1 #5 in `.omc/research/lotBN-probes`).
 */
interface PathCase {
  name: string;
  /** what the browser asks for first (direct entry) */
  from: string;
  /** where it lands */
  to: string;
  /** the page's German path, without the prefix (hreflang `de`) */
  de: string;
  /** the page's canonical path: its key with the params */
  canonical: string;
  page: string;
  /** raw, as the page received them */
  params: Record<string, string | string[]>;
  redirects: 0 | 1;
  /** the `<Link>` of `PathLinks` that reaches it by its canonical href (from a German page) */
  link?: string;
}
const PATH_CASES: PathCase[] = [
  {
    name: "a literal page by its key",
    from: "/de/p/about",
    to: "/de/p/ueber-uns",
    de: "/p/ueber-uns",
    canonical: "/p/about",
    page: "/p/about",
    params: {},
    redirects: 1,
    link: "about",
  },
  {
    name: "a literal page by its slug",
    from: "/de/p/ueber-uns",
    to: "/de/p/ueber-uns",
    de: "/p/ueber-uns",
    canonical: "/p/about",
    page: "/p/about",
    params: {},
    redirects: 0,
  },
  {
    name: "another locale's slug in en (root catch-all unlisted): one redirect to the page",
    from: "/en/p/ueber-uns",
    to: "/p/about",
    de: "/p/ueber-uns",
    canonical: "/p/about",
    page: "/p/about",
    params: {},
    redirects: 1,
  },
  {
    name: "another locale's slug in fr: one redirect to the page",
    from: "/fr/p/ueber-uns",
    to: "/fr/p/about",
    de: "/p/ueber-uns",
    canonical: "/p/about",
    page: "/p/about",
    params: {},
    redirects: 1,
  },
  {
    name: "[slug] by its key",
    from: "/de/p/blog/hello",
    to: "/de/p/artikel/hello",
    de: "/p/artikel/hello",
    canonical: "/p/blog/hello",
    page: "/p/blog/[slug]",
    params: { slug: "hello" },
    redirects: 1,
    link: "slug",
  },
  {
    name: "[...path]",
    from: "/de/p/doku/a/b",
    to: "/de/p/doku/a/b",
    de: "/p/doku/a/b",
    canonical: "/p/docs/a/b",
    page: "/p/docs/[...path]",
    params: { path: ["a", "b"] },
    redirects: 0,
    link: "rest",
  },
  {
    name: "the canonical owner: /de/p/neu/sale is the static page",
    from: "/de/p/neu/sale",
    to: "/de/p/rabatt",
    de: "/p/rabatt",
    canonical: "/p/news/sale",
    page: "/p/news/sale",
    params: {},
    redirects: 1,
    link: "owner",
  },
  {
    name: "the dynamic page keeps the ids no other page owns",
    from: "/de/p/neu/7",
    to: "/de/p/neu/7",
    de: "/p/neu/7",
    canonical: "/p/news/7",
    page: "/p/news/[id]",
    params: { id: "7" },
    redirects: 0,
    link: "news",
  },
  {
    name: "a listed static sibling beside a dynamic page",
    from: "/de/p/artikel/new",
    to: "/de/p/artikel/neu",
    de: "/p/artikel/neu",
    canonical: "/p/blog/new",
    page: "/p/blog/new",
    params: {},
    redirects: 1,
    link: "sibling",
  },
  {
    name: "an UNLISTED page file a mapped URL produces: Next's file router renders it (C3, named)",
    from: "/de/p/artikel/unlisted",
    to: "/de/p/artikel/unlisted",
    de: "/p/artikel/unlisted",
    canonical: "/p/blog/unlisted",
    page: "/p/blog/unlisted",
    params: {},
    redirects: 0,
  },
  {
    name: "a listed file at another locale's pattern path renders the file (S1)",
    from: "/de/p/artikel/help",
    to: "/de/p/artikel/help",
    de: "/p/artikel/help",
    canonical: "/p/artikel/help",
    page: "/p/artikel/help",
    params: {},
    redirects: 0,
    link: "help",
  },
  {
    name: "a slug with a dot, through the widened matcher (C2)",
    from: "/de/p/readme",
    to: "/de/p/liesmich.json",
    de: "/p/liesmich.json",
    canonical: "/p/readme",
    page: "/p/readme",
    params: {},
    redirects: 1,
    link: "readme",
  },
  {
    name: "a non-ASCII value, upper-case hex",
    from: "/de/p/artikel/%C3%BC",
    to: "/de/p/artikel/%C3%BC",
    de: "/p/artikel/%C3%BC",
    canonical: "/p/blog/%C3%BC",
    page: "/p/blog/[slug]",
    params: { slug: "%C3%BC" },
    redirects: 0,
    link: "umlaut",
  },
  {
    name: "a non-ASCII value, lower-case hex: no redirect, the bytes as sent",
    from: "/de/p/artikel/%c3%bc",
    to: "/de/p/artikel/%c3%bc",
    de: "/p/artikel/%C3%BC",
    canonical: "/p/blog/%C3%BC",
    page: "/p/blog/[slug]",
    params: { slug: "%C3%BC" },
    redirects: 0,
  },
  {
    name: "a non-ASCII value by its key, lower-case hex: the captured bytes as written",
    from: "/de/p/blog/%c3%bc",
    to: "/de/p/artikel/%c3%bc",
    de: "/p/artikel/%C3%BC",
    canonical: "/p/blog/%C3%BC",
    page: "/p/blog/[slug]",
    params: { slug: "%C3%BC" },
    redirects: 1,
  },
  {
    name: "a%2Fb captured stays a%2Fb (one segment)",
    from: "/de/p/blog/a%2Fb",
    to: "/de/p/artikel/a%2Fb",
    de: "/p/artikel/a%2Fb",
    canonical: "/p/blog/a%2Fb",
    page: "/p/blog/[slug]",
    params: { slug: "a%2Fb" },
    redirects: 1,
    link: "slash",
  },
  {
    name: "%20 and + in a value",
    from: "/de/p/artikel/a%20b+c",
    to: "/de/p/artikel/a%20b+c",
    de: "/p/artikel/a%20b%2Bc",
    canonical: "/p/blog/a%20b%2Bc",
    page: "/p/blog/[slug]",
    params: { slug: "a%20b%2Bc" },
    redirects: 0,
  },
  {
    name: "the unlisted root [...slug] serves an unknown path",
    from: "/de/catch/x",
    to: "/de/catch/x",
    de: "/catch/x",
    canonical: "/catch/x",
    page: "/[...slug]",
    params: { slug: ["catch", "x"] },
    redirects: 0,
    link: "catch",
  },
];

/** Percent-escapes in upper-case hex: how the SEO URLs are written (the core's encoded form). */
const upperHex = (path: string) => path.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
const OTHER = ["fr", "es", "uk", "ar"];
/** The hreflang set of a fixture page: only `de` has slugs. */
const pathHreflangs = ({ de, canonical }: PathCase) =>
  [
    ["en", `${SITE}${canonical}`],
    ["de", `${SITE}/de${upperHex(de)}`],
    ...OTHER.map((l) => [l, `${SITE}/${l}${canonical}`] as const),
    ["x-default", `${SITE}${canonical}`],
  ].sort();
/** The canonical tag of the page in the locale its URL names. */
const canonicalTag = (c: PathCase, to = c.to) => {
  const locale = to.split("/")[1]!;
  if (locale === "de") return `${SITE}/de${upperHex(c.de)}`;
  return OTHER.includes(locale) ? `${SITE}/${locale}${c.canonical}` : `${SITE}${c.canonical}`;
};
const unescapeHtml = (s: string) => s.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const markerIn = (html: string) => {
  const m = /data-testid="path-page"[^>]*data-page="([^"]*)"[^>]*data-params="([^"]*)"/.exec(
    markup(html),
  );
  return m && { page: m[1], params: JSON.parse(unescapeHtml(m[2])) };
};
const markerOn = async (page: Page) => {
  const p = text(page, "path-page");
  return {
    page: await p.getAttribute("data-page"),
    params: JSON.parse((await p.getAttribute("data-params")) ?? "{}"),
  };
};

/** Direct entry: the redirects walked one by one (at most one), then the landed response. */
const walk = async (get: ReturnType<typeof isolatedGet>, baseURL: string, from: string) => {
  let path = from;
  let redirects = 0;
  let res = await get(path);
  while (res.status >= 300 && res.status < 400) {
    redirects += 1;
    expect(redirects, `${from}: a second redirect`).toBeLessThanOrEqual(1);
    const next = new URL(res.location!, baseURL);
    expect(next.origin, `${from}: the redirect leaves the origin`).toBe(new URL(baseURL).origin);
    path = next.pathname + next.search;
    res = await get(path);
  }
  return { ...res, path, redirects };
};

test("12: localized pathnames on direct entry: one redirect at most, the page, its params, canonical and hreflang", async ({
  playwright,
  baseURL,
}) => {
  const get = isolatedGet(playwright, baseURL!);
  for (const c of PATH_CASES) {
    const res = await walk(get, baseURL!, c.from);
    const seo = seoLinks(res.text);
    expect({
      name: c.name,
      status: res.status,
      redirects: res.redirects,
      path: res.path,
      marker: markerIn(res.text),
      canonical: seo.canonical,
      alternates: [...seo.alternates].sort(),
    }).toEqual({
      name: c.name,
      status: 200,
      redirects: c.redirects,
      path: c.to,
      marker: { page: c.page, params: c.params },
      canonical: [canonicalTag(c)],
      alternates: pathHreflangs(c),
    });
  }
  // The default locale on its unprefixed key: no redirect, the English page.
  const en = await get("/p/blog/hello");
  expect(en.status).toBe(200);
  expect(en.text).toMatch(/<html lang="en"/);
  expect(markerIn(en.text)).toEqual({ page: "/p/blog/[slug]", params: { slug: "hello" } });
  // An unknown path under the root catch-all is still Next's 404.
  expect((await get("/de/nothing-here")).status).toBe(404);
});

test("12b: localized pathnames on client navigation: <Link> by canonical href, no redirect, the page, its params, canonical and hreflang", async ({
  page,
}) => {
  const redirects: string[] = [];
  page.on("response", (r) => r.status() >= 300 && r.status() < 400 && redirects.push(r.url()));
  await page.goto("/de/p/ueber-uns");
  await hydrated(page);
  const documentState = await watchDocument(page);
  for (const c of PATH_CASES.filter((x) => x.link)) {
    await text(page, `go-${c.link}`).click();
    await expect(page).toHaveURL(c.to);
    await expect.poll(() => markerOn(page), c.name).toEqual({ page: c.page, params: c.params });
    // `usePathname()`: the canonical path with concrete values.
    await expect(text(page, "client-pathname"), c.name).toHaveText(c.canonical);
    await expect
      .poll(async () => {
        const seo = seoLinks(await page.content());
        return { canonical: seo.canonical, alternates: [...seo.alternates].sort() };
      }, c.name)
      .toEqual({ canonical: [canonicalTag(c)], alternates: pathHreflangs(c) });
  }
  expect(redirects, "a client navigation by a localized <Link> redirects nothing").toEqual([]);
  expect(await documentState(), "client navigations, no full reload").toEqual(SAME_DOCUMENT);
});

test("12c: probe F.1 #7: the routing a Client Component gets keeps its pathnames object within a locale", async ({
  page,
}) => {
  const objects = () => page.evaluate(() => document.documentElement.dataset.pathnamesObjects);
  await page.goto("/de/p/ueber-uns");
  await hydrated(page);
  await expect.poll(objects).toBe("1");
  for (const link of ["slug", "rest", "owner"]) {
    await text(page, `go-${link}`).click();
    await expect(page).toHaveURL(/\/de\/p\/(artikel|doku|rabatt)/);
  }
  expect(await objects(), "the same map object across navigations within a locale").toBe("1");
  // Across a locale switch Next deserializes a new object of the same content (recorded by
  // the probe, not asserted: a framework fact); `RoutingProvider` keeps the first one, so the
  // map compiles once (packages/next/tests/pathnames-work.test.tsx).
  await text(page, "switch-uk").click();
  await expect(text(page, "nav-locale")).toHaveText("uk");
  await text(page, "switch-de").click();
  await expect(text(page, "nav-locale")).toHaveText("de");
  console.log(
    `probe F.1 #7: distinct pathnames objects after two locale switches: ${await objects()}`,
  );
});

test("12d: a locale switch on a pathnames page: one redirect to the page's URL in that locale, the same page and params", async ({
  page,
}) => {
  const hops: string[] = [];
  // Redirects that change the pathname. Next 16 also answers the RSC fetch of the target
  // with a same-path 307 that adds its `_rsc` cache key (Next's own, recorded in the report).
  page.on("response", (r) => {
    const location = r.headers()["location"];
    if (r.status() < 300 || r.status() >= 400 || !location) return;
    const from = new URL(r.url()).pathname;
    if (new URL(location, r.url()).pathname !== from) hops.push(from);
  });
  await page.goto("/de/p/artikel/hello");
  await hydrated(page);
  await text(page, "switch-en").click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/p\/blog\/hello$/);
  await expect
    .poll(() => markerOn(page))
    .toEqual({ page: "/p/blog/[slug]", params: { slug: "hello" } });
  await expect(text(page, "nav-locale")).toHaveText("en");
  expect(hops, "the switch: one redirect, from the prefixed switch URL").toEqual([
    "/en/p/blog/hello",
  ]);
});

test("12e: B1: the language switcher on a URL with brackets renders (a string href is never a template)", async ({
  playwright,
  baseURL,
}) => {
  const res = await isolatedGet(playwright, baseURL!)("/de/catch/[x]");
  expect(res.status).toBe(200);
  expect(markup(res.text)).toMatch(
    /data-testid="switch-en"[^>]*href="\/en\/catch\/\[x\]"|href="\/en\/catch\/\[x\]"[^>]*data-testid="switch-en"/,
  );
  // Lot C1 fix BLOCKER: the object-href twin of the same switcher.
  expect(markup(res.text)).toMatch(
    /data-testid="switch-obj-en"[^>]*href="\/en\/catch\/\[x\]\?from=obj"|href="\/en\/catch\/\[x\]\?from=obj"[^>]*data-testid="switch-obj-en"/,
  );
});

test("12f: C1, a named limit: usePathname on a displaced key's page whose key is another page's URL", async ({
  page,
  playwright,
  baseURL,
  errors,
}) => {
  // `/p/x/old` is `/p/alt` in German, and `/p/x/[id]` is the German URL of `/p/arch/[id]`.
  // Dynamic page: Next's server `usePathname` is the browser's URL: server and client agree.
  const dyn = await isolatedGet(playwright, baseURL!)("/de/p/alt-dyn");
  expect(testText(dyn.text, "next-pathname")).toBe("/de/p/alt-dyn");
  expect(testText(dyn.text, "client-pathname")).toBe("/p/x/dyn");
  await page.goto("/de/p/alt-dyn");
  await hydrated(page);
  await expect(text(page, "client-pathname")).toHaveText("/p/x/dyn");
  expect(errors, "no hydration error on the dynamic page").toEqual([]);
  // Prerendered page: Next renders it at its INTERNAL path and its server `usePathname` gives
  // that path, `/de/p/x/old`, which in German is `/p/arch/old`. The browser has `/de/p/alt`
  // (`/p/x/old`): React reports the mismatch (#418) and renders the client's. `defineRouting`
  // warns about such a map in development (README, named limit).
  const ssr = await isolatedGet(playwright, baseURL!)("/de/p/alt");
  expect(testText(ssr.text, "next-pathname")).toBe("/de/p/x/old");
  expect(testText(ssr.text, "client-pathname")).toBe("/p/arch/old");
  await page.goto("/de/p/alt");
  await hydrated(page);
  await expect(text(page, "client-pathname")).toHaveText("/p/x/old");
  await expect.poll(() => errors.some((e) => /#418|hydrat/i.test(e))).toBe(true);
  errors.splice(0, errors.length, ...errors.filter((e) => !/#418|hydrat/i.test(e)));
});

test("12g: core round 3: a page without a URL in a locale — hreflang omits it, the switch to it is inert, its canonical path there goes to the owner", async ({
  page,
  playwright,
  baseURL,
}) => {
  // `/p/blog/[slug]` with slug `neu`: its German URL `/de/p/artikel/neu` is `/p/blog/new`'s.
  const get = isolatedGet(playwright, baseURL!);
  const en = await get("/p/blog/neu");
  expect(en.status).toBe(200);
  expect(markerIn(en.text)).toEqual({ page: "/p/blog/[slug]", params: { slug: "neu" } });
  const seo = seoLinks(en.text);
  expect(seo.canonical).toEqual([`${SITE}/p/blog/neu`]);
  expect([...seo.alternates].sort()).toEqual(
    [
      ["en", `${SITE}/p/blog/neu`],
      ...OTHER.map((l) => [l, `${SITE}/${l}/p/blog/neu`] as const),
      ["x-default", `${SITE}/p/blog/neu`],
    ].sort(),
  );
  // The switch link to de, server-rendered: a plain <a> without href, disabled.
  expect(markup(en.text)).toMatch(/<a [^>]*data-testid="switch-de"[^>]*>/);
  const tag = /<a [^>]*data-testid="switch-de"[^>]*>/.exec(markup(en.text))![0];
  expect(tag).not.toMatch(/\shref=/);
  expect(tag).toMatch(/aria-disabled="true"/);
  // In the browser: clicking it does nothing.
  await page.goto("/p/blog/neu");
  await hydrated(page);
  // `aria-disabled` makes Playwright wait for the link to be enabled: force the click.
  await expect(text(page, "switch-de")).toHaveAttribute("aria-disabled", "true");
  await text(page, "switch-de").click({ force: true });
  await expect(text(page, "nav-locale")).toHaveText("en");
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/p\/blog\/neu$/);
  // A request for its German canonical path is redirected to the page that owns that URL.
  const de = await walk(get, baseURL!, "/de/p/blog/neu");
  expect({ path: de.path, redirects: de.redirects, marker: markerIn(de.text) }).toEqual({
    path: "/de/p/artikel/neu",
    redirects: 1,
    marker: { page: "/p/blog/new", params: {} },
  });
});

// Lot C1-Next (routing contract 5.3, 5.5, 5.2): `false`, template hrefs, translated params.

/** A raw GET with no cookie jar and no redirect following: status, Location, Set-Cookie, body. */
const rawGet = async (base: string, path: string, headers: Record<string, string> = {}) => {
  const response = await fetch(new URL(path, base), { headers, redirect: "manual" });
  return {
    status: response.status,
    location: response.headers.get("location"),
    cookies: response.headers.getSetCookie(),
    text: await response.text(),
  };
};
/** The three kinds of request a 404 and a bypass must hold for (probe 1 of lot C1-Next). */
const KINDS: Record<string, Record<string, string>> = {
  document: { "sec-fetch-dest": "document" },
  rsc: { "sec-fetch-dest": "empty", rsc: "1" },
  prefetch: { "sec-fetch-dest": "empty", rsc: "1", "next-router-prefetch": "1" },
};
const DE_COOKIE = { cookie: "comvi_locale=de", "accept-language": "de" };
/** Next 16 answers an RSC request without its `_rsc` cache key by a same-path 307 that adds it. */
const rscKey = (path: string, location: string | null) =>
  !!location && new URL(location, "http://x").pathname === path;

test("13: 5.3 on direct entry and every request kind: a page outside i18n bypasses i18n, a disabled locale and a prefixed outside page are 404, nothing written", async ({
  baseURL,
}) => {
  for (const [kind, headers] of Object.entries(KINDS)) {
    // `/outside`: no redirect, no rewrite to a locale, no locale header, no cookie.
    let res = await rawGet(baseURL!, "/outside", { ...headers, ...DE_COOKIE });
    // Only Next 16's own cache-key redirect of an RSC request is followed, and only when it
    // is exactly that: same path, an `_rsc` key added (review R3: no 307 passes silently).
    if (res.status === 307 && kind !== "document") {
      expect(rscKey("/outside", res.location), `${kind}: ${res.location}`).toBe(true);
      expect(new URL(res.location!, "http://x").searchParams.has("_rsc")).toBe(true);
      res = await rawGet(baseURL!, res.location!, { ...headers, ...DE_COOKIE });
    }
    expect({ kind, status: res.status, cookies: res.cookies }).toEqual({
      kind,
      status: 200,
      cookies: [],
    });
    if (kind === "document") {
      expect(markup(res.text)).toMatch(/data-testid="outside-page" data-locale-header="none"/);
      expect(seoLinks(res.text)).toEqual({ canonical: [], alternates: [] });
    }
    // The 404s: Next's not-found (the app has no root not-found: Next's default text).
    for (const path of ["/de/outside", "/en/outside", "/de/p/only"]) {
      const nf = await rawGet(baseURL!, path, { ...headers, cookie: "comvi_locale=en" });
      expect({ kind, path, status: nf.status, cookies: nf.cookies }).toEqual({
        kind,
        path,
        status: 404,
        cookies: [],
      });
      if (kind === "document") expect(nf.text).toContain("This page could not be found");
    }
  }
  // The page switched off in German: its other locales render; hreflang leaves de out.
  const only = await rawGet(baseURL!, "/p/only", KINDS.document);
  expect(only.status).toBe(200);
  expect(markerIn(only.text)).toEqual({ page: "/p/only", params: {} });
  const seo = seoLinks(only.text);
  expect(seo.canonical).toEqual([`${SITE}/p/only`]);
  expect([...seo.alternates].sort()).toEqual(
    [
      ["en", `${SITE}/p/only`],
      ["fr", `${SITE}/fr/p/seulement`],
      ...["es", "uk", "ar"].map((l) => [l, `${SITE}/${l}/p/only`] as const),
      ["x-default", `${SITE}/p/only`],
    ].sort(),
  );
  const fr = await rawGet(baseURL!, "/fr/p/seulement", KINDS.document);
  expect({ status: fr.status, marker: markerIn(fr.text) }).toEqual({
    status: 200,
    marker: { page: "/p/only", params: {} },
  });
  // The switch to de is inert in the server HTML: no href, aria-disabled.
  const tag = /<a [^>]*data-testid="switch-de"[^>]*>/.exec(markup(only.text))![0];
  expect(tag).not.toMatch(/\shref=/);
  expect(tag).toMatch(/aria-disabled="true"/);
  // A link to the page outside i18n is its unprefixed key path, also from a German page.
  const deAbout = await rawGet(baseURL!, "/de/p/ueber-uns", KINDS.document);
  expect(markup(deAbout.text)).toMatch(/<a data-testid="go-outside" href="\/outside">/);
});

test("13b: 5.3 on client navigation: to the page outside i18n, to a 404 by a plain link (its RSC fetch and document 404), the inert switch after hydration", async ({
  page,
  context,
  errors,
}) => {
  const statuses: Record<string, number[]> = {};
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/de/p/only", "/de/outside", "/outside"].includes(path))
      (statuses[path] ??= []).push(r.status());
  });
  await page.goto("/de/p/ueber-uns");
  await hydrated(page);
  const cookie = async () =>
    (await context.cookies()).find((c) => c.name === "comvi_locale")?.value ?? null;
  expect(await cookie()).toBe("de");
  // The German link to /p/only is inert (de is switched off for it).
  await expect(text(page, "go-only")).toHaveAttribute("aria-disabled", "true");
  await expect(text(page, "go-only")).not.toHaveAttribute("href", /./);
  // A plain next/link to /de/p/only: every response for it is a 404, and Next shows its 404.
  await text(page, "raw-de-only").click();
  await expect(page.getByText("This page could not be found")).toBeVisible();
  expect(statuses["/de/p/only"]?.length, "requests for /de/p/only").toBeGreaterThan(0);
  expect(new Set(statuses["/de/p/only"]), "only 404s for /de/p/only").toEqual(new Set([404]));
  expect(await cookie(), "a 404 writes no cookie").toBe("de");
  // To the page outside i18n by <Link> from a German page: its own root layout, no locale.
  await page.goto("/de/p/ueber-uns");
  await hydrated(page);
  await text(page, "go-outside").click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/outside$/);
  await expect(text(page, "outside-page")).toHaveAttribute("data-locale-header", "none");
  expect(await cookie(), "the bypass writes no cookie").toBe("de");
  expect(new Set(statuses["/outside"]), "the page outside i18n is never redirected").toEqual(
    new Set([200]),
  );
  // The inert switch on a page switched off in de, after hydration: a click does nothing.
  await page.goto("/fr/p/seulement");
  await hydrated(page);
  await expect(text(page, "switch-de")).toHaveAttribute("aria-disabled", "true");
  await text(page, "switch-de").click({ force: true });
  await expect(text(page, "nav-locale")).toHaveText("fr");
  await expect(page).toHaveURL(/\/fr\/p\/seulement$/);
  // From an English page, a plain next/link to /de/outside: 404.
  await page.goto("/p/about");
  await hydrated(page);
  await text(page, "raw-de-outside").click();
  await expect(page.getByText("This page could not be found")).toBeVisible();
  expect(new Set(statuses["/de/outside"])).toEqual(new Set([404]));
  // The browser logs each 404 response it loaded; those are the 404s asserted above.
  const notFound = /Failed to load resource: the server responded with a status of 404/;
  expect(errors.filter((e) => notFound.test(e)).length).toBeGreaterThan(0);
  errors.splice(0, errors.length, ...errors.filter((e) => !notFound.test(e)));
});

test("13c: 5.5 a template href: its URL in the server HTML, and a client navigation by it lands on the page with its params", async ({
  page,
  baseURL,
}) => {
  const de = await rawGet(baseURL!, "/de/p/ueber-uns", KINDS.document);
  expect(markup(de.text)).toMatch(
    /<a data-testid="go-template" href="\/de\/p\/artikel\/tmpl%20x">/,
  );
  const redirects: string[] = [];
  page.on("response", (r) => r.status() >= 300 && r.status() < 400 && redirects.push(r.url()));
  await page.goto("/de/p/ueber-uns");
  await hydrated(page);
  const documentState = await watchDocument(page);
  await text(page, "go-template").click();
  await expect(page).toHaveURL(/\/de\/p\/artikel\/tmpl%20x$/);
  await expect
    .poll(() => markerOn(page))
    .toEqual({ page: "/p/blog/[slug]", params: { slug: "tmpl%20x" } });
  expect(redirects.filter((u) => !/_rsc=/.test(u))).toEqual([]);
  expect(await documentState()).toEqual(SAME_DOCUMENT);
});

test("13d: 5.2 translated slugs: <LocaleParams> + useSwitchLocalePath, hreflang per locale, the SSR named limit, a switch and no stale values", async ({
  page,
  context,
  baseURL,
}) => {
  const ssr = await rawGet(baseURL!, "/p/post/hello", KINDS.document);
  expect(markerIn(ssr.text)).toEqual({ page: "/p/post/[slug]", params: { slug: "hello" } });
  // hreflang and canonical: each locale's own slug (getAlternates with params).
  const seo = seoLinks(ssr.text);
  expect(seo.canonical).toEqual([`${SITE}/p/post/hello`]);
  expect(Object.fromEntries(seo.alternates)).toMatchObject({
    en: `${SITE}/p/post/hello`,
    de: `${SITE}/de/p/beitrag/hallo`,
    fr: `${SITE}/fr/p/post/bonjour`,
    "x-default": `${SITE}/p/post/hello`,
  });
  // The named limit, measured: the server HTML of BOTH switchers (the layout's and the
  // page's own) has the untranslated slug; the values arrive after hydration.
  console.log(
    `C1 D SSR measure: layout lsw-de = ${testText(ssr.text, "lsw-de")}; page sls-de href = ${/data-testid="sls-de"[^>]*href="([^"]*)"|href="([^"]*)"[^>]*data-testid="sls-de"/.exec(markup(ssr.text))?.slice(1).find(Boolean)}`,
  );
  expect(testText(ssr.text, "lsw-de")).toBe("/de/p/beitrag/hello");
  // After hydration, both have the translated slug (no hydration error: the fixture fails on one).
  await page.goto("/p/post/hello");
  await hydrated(page);
  await expect(text(page, "lsw-de")).toHaveText("/de/p/beitrag/hallo");
  await expect(text(page, "sls-de")).toHaveAttribute("href", "/de/p/beitrag/hallo");
  await expect(text(page, "sls-fr")).toHaveAttribute("href", "/fr/p/post/bonjour");
  // The switch: the German page with its own slug, the cookie recorded.
  await text(page, "sls-de").click();
  await expect(page).toHaveURL(/\/de\/p\/beitrag\/hallo$/);
  await expect
    .poll(() => markerOn(page))
    .toEqual({ page: "/p/post/[slug]", params: { slug: "hallo" } });
  await expect
    .poll(async () => (await context.cookies()).find((c) => c.name === "comvi_locale")?.value)
    .toBe("de");
  await expect(text(page, "lsw-en")).toHaveText("/en/p/post/hello");
  // Away to another page: the post's values are not applied there.
  await text(page, "go-about").click();
  await expect(page).toHaveURL(/\/de\/p\/ueber-uns$/);
  await expect(text(page, "lsw-en")).toHaveText("/en/p/about");
  // Fix round item 5: post -> another post by client navigation: the second post's slugs,
  // never the first's.
  await page.goto("/p/post/hello");
  await hydrated(page);
  await expect(text(page, "lsw-de")).toHaveText("/de/p/beitrag/hallo");
  const stale: string[] = [];
  await text(page, "go-other-post").click();
  await expect(page).toHaveURL(/\/p\/post\/world$/);
  await expect
    .poll(async () => {
      const shown = await text(page, "lsw-de").textContent();
      if (shown === "/de/p/beitrag/hallo" || shown === "/de/p/world") stale.push(shown);
      return shown;
    })
    .toBe("/de/p/beitrag/welt");
  await expect(text(page, "sls-de")).toHaveAttribute("href", "/de/p/beitrag/welt");
  expect(
    stale.filter((s) => s.endsWith("/hallo")),
    "the first post's slug on the second",
  ).toEqual([]);
  // And back to English by the page switcher.
  await page.goto("/de/p/beitrag/hallo");
  await hydrated(page);
  await expect(text(page, "sls-en")).toHaveAttribute("href", "/en/p/post/hello");
  await text(page, "sls-en").click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/p\/post\/hello$/);
  await expect(text(page, "nav-locale")).toHaveText("en");
});

test("13f: a visitor-dependent routing 404 (redirectOn all, the page switched off in the default locale) is not publicly cacheable", async ({
  baseURL,
}) => {
  const res = await fetch(new URL("/p/noen", baseURL), {
    redirect: "manual",
    headers: KINDS.document,
  });
  const cache = res.headers.get("cache-control") ?? "";
  expect({ status: res.status, cache }).toEqual({ status: 404, cache: expect.any(String) });
  expect(cache).not.toMatch(/public|s-maxage|max-age=[1-9]/);
  expect(cache).toMatch(/\bprivate\b/);
  expect(cache).toMatch(/\bno-store\b/);
  // Another visitor (Accept-Language de) is redirected from the same URL.
  const de = await rawGet(baseURL!, "/p/noen", { ...KINDS.document, "accept-language": "de" });
  expect({ status: de.status, location: de.location }).toEqual({
    status: 307,
    location: "/de/p/noen",
  });
});

test("13f2: with the app's own detector a prefixed URL's routing 404 depends on the visitor and is not publicly cacheable", async ({
  baseURL,
}) => {
  // /p/only has no German URL: the detector's de is a 404 at /en/p/only, its en is the page.
  const get = (locale: string) =>
    fetch(new URL("/en/p/only", baseURL), {
      redirect: "manual",
      headers: { ...KINDS.document, "x-e2e-detector": locale },
    });
  const de = await get("de");
  const cache = de.headers.get("cache-control") ?? "";
  expect({ status: de.status, cache }).toEqual({ status: 404, cache: expect.any(String) });
  expect(cache).toMatch(/\bprivate\b/);
  expect(cache).toMatch(/\bno-store\b/);
  expect(cache).not.toMatch(/public|s-maxage|max-age=[1-9]/);
  // The other visitor (detector en) is sent to the English page's public URL (as-needed drops
  // the prefix): a temporary, private redirect too.
  const en = await get("en");
  expect({
    status: en.status,
    location: new URL(en.headers.get("location") ?? "", baseURL).pathname,
  }).toEqual({ status: 307, location: "/p/only" });
  expect(en.headers.get("cache-control") ?? "").toMatch(
    /\bprivate\b.*\bno-store\b|\bno-store\b.*\bprivate\b/,
  );
});

test("13f3: a continued page whose locale depends on the visitor is private over Next's own caching; a URL that names its locale keeps Next's", async ({
  baseURL,
}) => {
  const get = (path: string, headers: Record<string, string> = KINDS.document) =>
    fetch(new URL(path, baseURL), { redirect: "manual", headers });
  const isPrivate = (cache: string) => {
    expect(cache).toMatch(/\bprivate\b/);
    expect(cache).toMatch(/\bno-store\b/);
    expect(cache).not.toMatch(/public|s-maxage|max-age=[1-9]/);
  };
  // `/` (prerendered `/en`, which Next serves with `s-maxage`) is English for this visitor and a
  // redirect to /de for the next: private, its RSC fetch too, which still answers the page.
  const root = await get("/");
  expect(root.status).toBe(200);
  isPrivate(root.headers.get("cache-control") ?? "");
  // Followed: Next 16 first redirects an RSC request without its `_rsc` parameter.
  const rsc = await fetch(new URL("/", baseURL), { headers: KINDS.rsc });
  expect(rsc.status).toBe(200);
  expect(rsc.headers.get("content-type") ?? "").toMatch(/text\/x-component/);
  isPrivate(rsc.headers.get("cache-control") ?? "");
  // A prefixed URL and the default locale's unprefixed non-root URL of a prerendered page:
  // Next's own header.
  for (const path of ["/uk", "/sc", "/uk/sc"]) {
    const res = await get(path);
    expect(res.status, path).toBe(200);
    expect(res.headers.get("cache-control") ?? "", path).toMatch(/s-maxage/);
  }
  // The app's own detector decides every URL: the same prerendered page, Next's `s-maxage`
  // above, is private once the detector runs (`/admin` would not show it: it is dynamic).
  const detected = await get("/sc", { ...KINDS.document, "x-e2e-detector": "none" });
  expect(detected.status).toBe(200);
  isPrivate(detected.headers.get("cache-control") ?? "");
});

test("13f4: a layout switcher after a client navigation has the query of the page shown, not the one it hydrated on", async ({
  page,
}) => {
  await page.goto("/de/admin?color=red");
  await hydrated(page);
  await expect(text(page, "lsw-en")).toHaveText("/en/admin?color=red");
  await text(page, "nav-home").click();
  await expect(page).toHaveURL(/\/de$/);
  await expect(text(page, "server-title")).toHaveText(catalog("de")["home.title"]);
  await expect(text(page, "lsw-en")).toHaveText("/en");
});

test("13f5: a layout switcher follows a change of the query alone, where the browser has the Navigation API", async ({
  page,
}) => {
  await page.goto("/de/admin");
  await hydrated(page);
  await expect(text(page, "lsw-en")).toHaveText("/en/admin");
  expect(await page.evaluate(() => "navigation" in globalThis), "Chromium has the API").toBe(true);

  await text(page, "nav-same-query").click();

  await expect(page).toHaveURL(/\/de\/admin\?sort=price$/);
  await expect(text(page, "lsw-en")).toHaveText("/en/admin?sort=price");
});

test("13g: the documented matcher routes a page whose first segment only starts with api", async ({
  baseURL,
}) => {
  const res = await rawGet(baseURL!, "/apiary", KINDS.document);
  expect({
    status: res.status,
    lang: /<html lang="(\w+)"/.exec(res.text)?.[1],
    page: markerIn(res.text)?.page,
  }).toEqual({ status: 200, lang: "en", page: "/apiary" });
});

test("13e: 5.3 the one reselection in a real app (redirectOn all on /p/only): a de cookie is skipped, the next source or the default answers, no cookie; the redirect's follow-up keeps the de cookie (the page has no German URL)", async ({
  baseURL,
}) => {
  // Cookie de (switched off), Accept-Language fr: one redirect to the French page, no cookie.
  const fr = await rawGet(baseURL!, "/p/only", {
    ...KINDS.document,
    cookie: "comvi_locale=de",
    "accept-language": "fr",
  });
  expect({ status: fr.status, location: fr.location, cookies: fr.cookies }).toEqual({
    status: 307,
    location: "/fr/p/seulement",
    cookies: [],
  });
  // Its follow-up names fr by the prefix, but the page has no German URL: the de cookie stays
  // (a page missing in the visitor's language does not change their language).
  const after = await rawGet(baseURL!, fr.location!, {
    ...KINDS.document,
    cookie: "comvi_locale=de",
  });
  expect(after.status).toBe(200);
  expect(markerIn(after.text)).toEqual({ page: "/p/only", params: {} });
  expect(after.cookies).toEqual([]);
  // Cookie de and no other source: the default locale's page, rendered in place, no cookie.
  const en = await rawGet(baseURL!, "/p/only", { ...KINDS.document, cookie: "comvi_locale=de" });
  expect({
    status: en.status,
    cookies: en.cookies,
    lang: /<html lang="(\w+)"/.exec(en.text)?.[1],
  }).toEqual({ status: 200, cookies: [], lang: "en" });
  expect(markerIn(en.text)).toEqual({ page: "/p/only", params: {} });
});

// useI18n(), useLocale() and <T> in Server Components (app/[locale]/sc), under the page's
// getI18n.bindServerHooks({ locale }).
const UK_ACCOUNT = catalog("uk", "account");
const intro = (name: string) => UK["home.intro"].replace("{name}", name);

test("14: the server useI18n(), <T> and useLocale(): the text in the server HTML, a second namespace the page loaded, a shared component the same on both sides", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/uk/sc")).text();
  expect(testText(html, "sc-sync")).toBe(intro("Server"));
  expect(testText(html, "sc-flags")).toBe("ltr false false uk");
  expect(testText(html, "sc-bound")).toBe("3 товара у кошику");
  expect(testText(html, "sc-async")).toBe(intro("Async"));
  expect(testText(html, "sc-account")).toBe(`${UK_ACCOUNT.title} true`);
  expect(testText(html, "sc-t-ns")).toBe(UK_ACCOUNT.title);
  expect(markup(html)).toContain(
    'data-testid="sc-rich">Будь ласка, <a href="https://comvi.io/docs">натисніть тут</a> для деталей.',
  );
  expect(markup(html)).toContain(
    'data-testid="sc-components">Натисніть <a href="https://comvi.io/x"><strong>це посилання</strong></a> для допомоги.',
  );
  // One file with no "use client", rendered by a Server and by a Client Component.
  const shared = (id: string) =>
    new RegExp(`data-testid="${id}">([\\s\\S]*?)</p>`).exec(markup(html))?.[1];
  expect(shared("shared-server")).toContain(intro("Shared"));
  expect(shared("shared-server")).toBe(shared("shared-client"));
  // The hydration warns of nothing (the fixture fails on any console error).
  await page.goto("/uk/sc");
  await hydrated(page);
  await expect(text(page, "shared-client")).toHaveText(
    (await text(page, "shared-server").textContent())!,
  );
});

test("14b: the server hooks on a client navigation to their page and on a locale switch: the right text, no full reload", async ({
  page,
}) => {
  await page.goto("/uk/sc-late");
  await hydrated(page);
  const documentState = await watchDocument(page);
  await text(page, "to-sc").click();
  await expect(page).toHaveURL(/\/uk\/sc$/);
  await expect(text(page, "sc-sync")).toHaveText(intro("Server"));
  await expect(text(page, "sc-account")).toHaveText(`${UK_ACCOUNT.title} true`);
  await text(page, "switch-en").click();
  await expect(page).toHaveURL(/\/sc$/);
  await expect(text(page, "sc-sync")).toHaveText(
    catalog("en")["home.intro"].replace("{name}", "Server"),
  );
  await expect(text(page, "sc-flags")).toHaveText("ltr false false en");
  expect(await documentState(), "client navigations, no full reload").toEqual(SAME_DOCUMENT);
});

test("14c: a page that forgot getI18n(): a full load reads the layout's call (an order, which the page's wait arranges), a client navigation fails with the Comvi error of this page", async ({
  page,
  request,
  errors,
}) => {
  // TIMING-DEPENDENT: a page without its own binding is unsupported. Its full load renders here
  // only because the page waits before it reads, so the layout's binding has run; without the
  // wait it fails, and the outcome may differ between `next dev` and `next start`.
  const html = await (await request.get("/uk/sc-late")).text();
  expect(testText(html, "sc-late")).toBe(intro("Late"));
  // A client navigation renders the page alone: the server hooks throw, nothing of the page
  // renders, and the error page shows the digest of that error.
  await page.goto("/uk/sc");
  await hydrated(page);
  await text(page, "to-sc-late").click();
  // Next 15 ("Digest: n") and 16 ("ERROR n") word their error page differently.
  const shown = page.getByText(/^(Digest: |ERROR )\d+$/);
  await expect(shown).toBeVisible();
  await expect(text(page, "sc-late")).toHaveCount(0);
  const digest = /\d+/.exec((await shown.textContent())!)![0];
  // The runner finds this digest under the Comvi message in the server's log: the error of
  // this navigation, not one any other check provoked.
  seenError(digest, "and nothing has bound one before this component");
  // The failed navigation's own console errors are this test's subject.
  errors.length = 0;
});

test("14d: an async Server Component that reads, before its first await, a namespace no binding loaded: a 500 that ends (the runner reads the Comvi message in the server's log)", async ({
  request,
}) => {
  const response = await request.get("/uk/sc-async", { timeout: 10_000 });
  expect(response.status()).toBe(500);
  // the body ends: React's own suspend error left the response open on Next 16
  await response.body();
});

test("14e: a not-found boundary is a scope of its own: it reads with the t of its own getI18n(), in its locale", async ({
  page,
  errors,
}) => {
  const response = await page.goto("/uk/sc-missing/sub");
  expect(response?.status()).toBe(404);
  await expect(text(page, "sc-not-found")).toHaveText(`[uk] ${UK["nav.home"]}`);
  // the 404 document's own console line
  const others = errors.filter((e) => !/status of 404/.test(e));
  errors.length = 0;
  expect(others).toEqual([]);
});

test("14f: overlapping streamed requests in two locales: every response reads the server hooks of its own request", async ({
  request,
}) => {
  const EN_HOME = catalog("en")["nav.home"];
  const runs = Array.from({ length: 40 }, (_, i) => ({
    locale: i % 2 ? "uk" : "en",
    // staggered, so the parts of one request stream while others start and finish
    ms: (i * 37) % 150,
  }));
  const bodies = await Promise.all(
    runs.map(async ({ locale, ms }) => {
      const res = await request.get(`${locale === "en" ? "" : "/uk"}/sc-stream?ms=${ms}`);
      expect(res.status()).toBe(200);
      return res.text();
    }),
  );
  runs.forEach(({ locale }, i) => {
    const own = locale === "uk" ? `[uk] ${UK["nav.home"]}` : `[en] ${EN_HOME}`;
    const other = locale === "uk" ? `[en] ${EN_HOME}` : `[uk] ${UK["nav.home"]}`;
    expect(bodies[i], `request ${i} (${locale})`).toContain(`data-testid="sc-stream">${own}`);
    expect(bodies[i]).not.toContain(other);
  });
});

test("14g: the wrong-locale sequence: a preview's getI18n({ locale: \"en\" }) never sets the hooks' locale; a full load renders the layout's binding (uk), a client navigation throws", async ({
  page,
  request,
  errors,
}) => {
  // TIMING-DEPENDENT: the full load renders the layout's binding only because the page's reader
  // waits (an unbound page is unsupported); the client navigation is the check that holds.
  const html = await (await request.get("/uk/sc-wrong")).text();
  expect(testText(html, "sc-wrong-preview")).toBe(
    catalog("en")["home.intro"].replace("{name}", "Preview"),
  );
  // Late: the layout's binding (uk) has run on a full load. Never the preview's English.
  expect(testText(html, "sc-wrong")).toBe(intro("Wrong"));
  await page.goto("/uk/sc");
  await hydrated(page);
  await text(page, "to-sc-wrong").click();
  const shown = page.getByText(/^(Digest: |ERROR )\d+$/);
  await expect(shown).toBeVisible();
  await expect(text(page, "sc-wrong")).toHaveCount(0);
  // this navigation's error is the missing binding, not any error of the run
  seenError(
    /\d+/.exec((await shown.textContent())!)![0],
    "and nothing has bound one before this component",
  );
  expect(await page.content()).not.toContain(
    catalog("en")["home.intro"].replace("{name}", "Wrong"),
  );
  errors.length = 0;
});

test("14h: plain getI18n() calls of other locales beside the bound hooks: a preview, a switcher's labels, generateMetadata", async ({
  request,
}) => {
  const html = await (await request.get("/uk/sc-preview")).text();
  expect(testText(html, "sc-preview-bound")).toBe(`uk ${intro("Bound")}`);
  expect(testText(html, "sc-preview-en")).toBe(
    catalog("en")["home.intro"].replace("{name}", "Preview"),
  );
  expect(testText(html, "sc-preview-switcher")).toContain(
    catalog("en")["home.intro"].replace("{name}", "en"),
  );
  expect(html).toContain(`<title>${catalog("en")["home.intro"].replace("{name}", "Meta")}</title>`);
});

test("the first render at /en/admin (as-needed): the public URL through Next's History API; Back and Forward stay in the document, the entry's own field kept", async ({
  page,
  baseURL,
}) => {
  await expectCanonicalFirstLoad(page, baseURL!, "/en/admin", {
    link: (p) => p.getByTestId("nav-home"),
    path: "/",
  });
});

test("the first render at /en/admin (as-needed) under a History API wrapper installed before hydration: the public URL through Next's History API; Back and Forward stay in the document, the entry's own field kept", async ({
  page,
  baseURL,
}) => {
  await expectCanonicalFirstLoad(
    page,
    baseURL!,
    "/en/admin",
    {
      link: (p) => p.getByTestId("nav-home"),
      path: "/",
    },
    true,
  );
});

// ---------------------------------------------------------------------------------------------
// COMVI-282: `<LocaleParams value>` around a switcher on `/e/entry/[slug]` (`hello` / `hallo` /
// `bonjour`): the header's switcher is the parallel route `@switcher` of a layout, the page has
// its own. Both have the translated slug in the server HTML. The slot's `[...page]` file is the
// switcher of `/e/plain` and `/e/tag/[slug]`.
// ---------------------------------------------------------------------------------------------

const hrefOf = (html: string, id: string) => {
  const tag = new RegExp(`<a\\b[^>]*data-testid="${id}"[^>]*>`).exec(markup(html))?.[0] ?? "";
  return /\shref="([^"]*)"/.exec(tag)?.[1];
};
const cmsOf = async (baseURL: string): Promise<{ asked: Record<string, number> }> =>
  (await fetch(new URL("/api/entries", baseURL))).json();

/** Next's request for a navigation, not one of its prefetches. */
const isNavigationRsc = (request: Request) => {
  const headers = request.headers();
  return (
    !!headers.rsc && !headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"]
  );
};

test("13h: <LocaleParams> around a switcher: the header's and the page's own have the translated slug in the server HTML, with one request per page", async ({
  baseURL,
}) => {
  for (const [url, slug, en, de] of [
    ["/e/entry/hello", "hello", "/e/entry/hello", "/de/e/eintrag/hallo"],
    ["/de/e/eintrag/welt", "welt", "/en/e/entry/world", "/de/e/eintrag/welt"],
  ] as const) {
    const before = (await cmsOf(baseURL!)).asked[slug] ?? 0;
    const { text: html } = await rawGet(baseURL!, url, KINDS.document);
    for (const id of ["head", "body"])
      expect([url, id, hrefOf(html, `${id}-en`), hrefOf(html, `${id}-de`)]).toEqual([
        url,
        id,
        en,
        de,
      ]);
    expect(((await cmsOf(baseURL!)).asked[slug] ?? 0) - before).toBe(1);
  }
  // An unknown entry: the slot renders with the slug on screen (the status is the page's, which
  // streams behind `loading.tsx`).
  const { text: html } = await rawGet(baseURL!, "/e/entry/none", KINDS.document);
  expect(hrefOf(html, "head-de")).toBe("/de/e/eintrag/none");
});

test("13i: the slot's switcher across client navigations: another entry, pages without values, a refresh, Back into the layout, an entry that answers late, the switch", async ({
  page,
  baseURL,
}) => {
  const head = (l: string) => text(page, `head-${l}`);
  const title = (t: string) => expect(text(page, "entry-title")).toHaveText(t);
  await page.goto("/e/entry/hello");
  await hydrated(page);
  await expect(head("de")).toHaveAttribute("href", "/de/e/eintrag/hallo");
  await text(page, "go-world").click();
  await title("world");
  await expect(head("de")).toHaveAttribute("href", "/de/e/eintrag/welt");
  await text(page, "go-plain").click();
  await title("plain");
  await expect(head("de")).toHaveAttribute("href", "/de/e/plain");
  await page.goBack();
  await title("world");
  await expect(head("de")).toHaveAttribute("href", "/de/e/eintrag/welt");
  // A page with a parameter of the same name, refreshed, then left and opened again with Back:
  // the layout and its slot mount anew there.
  await text(page, "go-tag").click();
  await title("tag");
  await expect(head("de")).toHaveAttribute("href", "/de/e/stichwort/red");
  await expect(text(page, "refresh")).toHaveAttribute("data-refreshed", "0");
  await text(page, "refresh").click();
  await expect(text(page, "refresh")).toHaveAttribute("data-refreshed", "1");
  await expect(head("de")).toHaveAttribute("href", "/de/e/stichwort/red");
  await text(page, "go-away").click();
  await expect(page).toHaveURL(/\/p\/about$/);
  await page.goBack();
  await title("tag");
  await expect(head("de")).toHaveAttribute("href", "/de/e/stichwort/red");
  // An entry whose data come after the visitor has gone on.
  const late = (await cmsOf(baseURL!)).asked.late ?? 0;
  const answer = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith("/e/entry/late") && isNavigationRsc(r.request()),
  );
  await text(page, "go-late").click();
  await expect.poll(async () => (await cmsOf(baseURL!)).asked.late ?? 0).toBeGreaterThan(late);
  await text(page, "go-tag").click();
  await title("tag");
  // The late page has arrived whole (`null`: no error). Nothing shows that the router dropped it:
  // two frames give it the time, and the steps below read the same switcher again.
  expect(await (await answer).finished()).toBeNull();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(head("de")).toHaveAttribute("href", "/de/e/stichwort/red");
  // The section's home page, the same two ways.
  await text(page, "go-home").click();
  await title("home");
  await expect(head("de")).toHaveAttribute("href", "/de/e");
  await text(page, "go-world").click();
  await title("world");
  await text(page, "go-home").click();
  await title("home");
  await text(page, "go-away").click();
  await expect(page).toHaveURL(/\/p\/about$/);
  await page.goBack();
  await title("home");
  await expect(head("de")).toHaveAttribute("href", "/de/e");
  await page.goto("/e/entry/hello");
  await hydrated(page);
  await head("de").click();
  await expect(page).toHaveURL(/\/de\/e\/eintrag\/hallo$/);
  await title("hallo");
  await expect(head("en")).toHaveAttribute("href", "/en/e/entry/hello");
});
