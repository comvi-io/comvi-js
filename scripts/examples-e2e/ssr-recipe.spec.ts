import fs from "node:fs";
import path from "node:path";
import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The SSR recipes on comvi.io/docs/i18n/ssr, as `examples/sveltekit` and
 * `examples/solidstart` run them: a request-scoped instance on the server,
 * the catalogs handed to the client as data, the locale in the URL (`/` is
 * English, `/uk` Ukrainian).
 *
 * Run by `run.mjs` only, against a production build: `recipe` runs a–d2 on the
 * example as committed, `failed` runs g–h6, `pressure` runs e and `shared`
 * runs e2 against the `RECIPE_VARIANTS` builds of it (lib.mjs). As in `scenario.spec.ts`, the
 * critical texts are literals here, and every test fails on its own on a
 * `console.error`, an uncaught error or a hydration warning.
 */

const env = (name: string): string => {
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(`${name} is not set — run this through \`pnpm examples:e2e\`.`);
  }
  return value;
};

const LOCALES_DIR = env("E2E_LOCALES_DIR");
const CONSOLE_LOG = env("E2E_CONSOLE_LOG");

const LOCALES = ["en", "uk", "de", "ar"] as const;
type Locale = (typeof LOCALES)[number];

const GREETING: Record<Locale, string> = {
  en: "Hello, Ada! Good to see you again.",
  uk: "Привіт, Ada! Раді бачити знову.",
  de: "Hallo, Ada! Schön, dich wiederzusehen.",
  ar: "مرحبًا يا Ada! سعداء برؤيتك مجددًا.",
};

/** `cart.items` at 1 and 2: uk 2 is `few`, ar 2 is `two`. */
const CART: Record<Locale, [string, string]> = {
  en: ["1 item in your cart", "2 items in your cart"],
  uk: ["1 товар у кошику", "2 товари у кошику"],
  de: ["1 Artikel im Warenkorb", "2 Artikel im Warenkorb"],
  ar: ["منتج واحد في سلتك", "منتجان في سلتك"],
};

/** `docs.read_more` through `<T>`: the paragraph's text. */
const READ_MORE: Record<Locale, string> = {
  en: "Read the Comvi documentation to go further.",
  uk: "Прочитайте документацію Comvi, щоб дізнатися більше.",
  de: "Lies die Comvi-Dokumentation, um weiterzukommen.",
  ar: "اقرأ توثيق Comvi للمزيد.",
};

/** `fallback.only_en`: uk and ar lack it, so the payload must carry en. */
const ONLY_EN: Record<Locale, string> = {
  en: "This sentence is missing from the Ukrainian catalog.",
  uk: "This sentence is missing from the Ukrainian catalog.",
  de: "Dieser Satz fehlt im ukrainischen Katalog.",
  ar: "This sentence is missing from the Ukrainian catalog.",
};

const DIR: Record<Locale, string> = { en: "ltr", uk: "ltr", de: "ltr", ar: "rtl" };

const pathFor = (locale: Locale, page = "/") =>
  locale === "en" ? page : page === "/" ? `/${locale}` : `/${locale}${page}`;

// ── catalog reads, for smoke checks only ──────────────────────────────────

type Catalog = { [key: string]: string | Catalog };

function flatten(catalog: Catalog, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalog)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[full] = value;
    else Object.assign(out, flatten(value, full));
  }
  return out;
}

const flat = Object.fromEntries(
  LOCALES.map((locale) => [
    locale,
    flatten(
      JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), "utf8")) as Catalog,
    ),
  ]),
) as Record<Locale, Record<string, string>>;

const RAW_KEYS = Object.keys(flat.en);
const rawKeysIn = (text: string) => RAW_KEYS.filter((key) => text.includes(key));

/** Server HTML as a reader sees it before any script runs. */
function visibleText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<template\b[\s\S]*?<\/template>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?(a|span|strong|em|b|i|code)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/** Each page's translated `<title>`: the app's name, or the page's name and then the app's. */
const titleFor = (locale: Locale, about = false) =>
  about ? `${flat[locale]["nav.about"]} · ${flat[locale]["app.title"]}` : flat[locale]["app.title"];

/** The text of the first `<title>` in server HTML. */
function titleText(html: string): string | undefined {
  return /<title\b[^>]*>([^<]*)<\/title>/.exec(html)?.[1];
}

function htmlAttribute(html: string, name: string): string | undefined {
  return new RegExp(`<html\\b[^>]*\\b${name}="([^"]*)"`).exec(html)?.[1];
}

/**
 * The text of the element carrying `data-testid`, read off server HTML. A
 * `<template>` is not on screen: streamed SolidStart markup waits in one for
 * a script to swap it in.
 */
function testIdText(html: string, id: string): string | undefined {
  const shown = html.replace(/<template\b[\s\S]*?<\/template>/gi, "");
  const match = new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</p>`).exec(shown);
  return match ? visibleText(`<p>${match[1]}</p>`).trim() : undefined;
}

// ── browser errors, judged per test ───────────────────────────────────────

/**
 * Svelte reports a hydration mismatch as a `console.warn` and repairs the DOM,
 * so a warning that names hydration fails the test like an error does.
 */
const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [
    async ({ page }, use, testInfo) => {
      const errors: string[] = [];
      const lines: string[] = [];
      page.on("console", (entry) => {
        lines.push(`${entry.type()}: ${entry.text()}`);
        if (entry.type() === "error" || /hydrat/i.test(entry.text())) {
          errors.push(`console.${entry.type()}: ${entry.text()}`);
        }
      });
      page.on("pageerror", (error) => {
        lines.push(`uncaught: ${error.message}`);
        errors.push(`uncaught: ${error.message}`);
      });
      await use(errors);
      const step = testInfo.title.split(":")[0];
      fs.appendFileSync(CONSOLE_LOG, lines.map((line) => `[${step}] ${line}\n`).join(""));
      if (errors.length > 0) {
        throw new Error(`browser errors during this test:\n${errors.join("\n")}`);
      }
    },
    { auto: true },
  ],
});

async function expectPage(page: Page, locale: Locale): Promise<void> {
  await expect(page.getByTestId("greeting")).toHaveText(GREETING[locale]);
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.locator("html")).toHaveAttribute("dir", DIR[locale]);
  await expect(page.getByTestId(`locale-${locale}`)).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveTitle(titleFor(locale));
}

async function expectAbout(page: Page, locale: Locale): Promise<void> {
  await expect(page.getByTestId("about")).toHaveText(flat[locale]["about.body"]);
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.locator("html")).toHaveAttribute("dir", DIR[locale]);
  await expect(page).toHaveTitle(titleFor(locale, true));
}

/**
 * Record when the recipe's effect writes `<html lang>`. The server sends the
 * attribute in the markup, which the parser sets without a mutation record;
 * the layout's effect writes it again only once the app has hydrated, and a
 * write records a mutation even when the value is the same. Call before
 * `goto`.
 */
async function watchHydration(page: Page): Promise<void> {
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      if (records.some((record) => record.attributeName === "lang")) {
        (window as { __hydrated?: boolean }).__hydrated = true;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["lang"] });
  });
}

/**
 * Wait until the page has hydrated: server HTML shows the same text before
 * any script runs, and a click before hydration is lost (a link click turns
 * into a full page load).
 */
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as { __hydrated?: boolean }).__hydrated === true);
}

const sameDocument = (page: Page) =>
  page.evaluate(() => (window as { __sameDocument?: boolean }).__sameDocument);

/** Click a link and check the page did not reload: client navigation only. */
async function follow(page: Page, testId: string, to: string): Promise<void> {
  await page.getByTestId(testId).click();
  await expect(page).toHaveURL((url) => url.pathname === to);
  expect(await sameDocument(page), `following ${testId} to ${to} reloaded the page`).toBe(true);
}

/** Go Back and check the page did not reload. */
async function back(page: Page, to: string): Promise<void> {
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === to);
  expect(await sameDocument(page), `Back to ${to} reloaded the page`).toBe(true);
}

// ── the steps ─────────────────────────────────────────────────────────────

test("a: the server HTML is translated, with <html lang dir>, and readable without JavaScript", async ({
  request,
  browser,
}) => {
  for (const locale of LOCALES) {
    const response = await request.get(pathFor(locale));
    expect(response.status(), `GET ${pathFor(locale)}`).toBe(200);
    const html = await response.text();
    expect(htmlAttribute(html, "lang"), `${locale}: <html lang>`).toBe(locale);
    expect(htmlAttribute(html, "dir"), `${locale}: <html dir>`).toBe(DIR[locale]);
    expect(titleText(html), `${locale}: <title>`).toBe(titleFor(locale));
    expect(testIdText(html, "greeting"), `${locale}: greeting`).toBe(GREETING[locale]);
    expect(testIdText(html, "read-more"), `${locale}: <T>`).toBe(READ_MORE[locale]);
    expect(testIdText(html, "only-en"), `${locale}: fallback`).toBe(ONLY_EN[locale]);
    expect(visibleText(html), `${locale}: plural`).toContain(CART[locale][0]);
    expect(rawKeysIn(visibleText(html)), `${locale}: raw keys in the HTML`).toEqual([]);
  }

  for (const locale of ["en", "uk"] as const) {
    const response = await request.get(pathFor(locale, "/about"));
    expect(response.status(), `GET ${pathFor(locale, "/about")}`).toBe(200);
    const about = await response.text();
    expect(htmlAttribute(about, "lang"), `${locale}: about <html lang>`).toBe(locale);
    expect(testIdText(about, "about"), `${locale}: about`).toBe(flat[locale]["about.body"]);
    expect(titleText(about), `${locale}: about <title>`).toBe(titleFor(locale, true));
  }

  // A link preview or a reader with scripts off gets the server HTML only.
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto("/uk");
    await expect(page.getByTestId("greeting")).toBeVisible();
    await expect(page.getByTestId("greeting")).toHaveText(GREETING.uk);
  } finally {
    await context.close();
  }
});

test("b: hydration keeps the server's Ukrainian text, then the page answers clicks", async ({
  page,
}) => {
  await watchHydration(page);
  await page.addInitScript(() => {
    const states: string[] = [];
    (window as { __states?: string[] }).__states = states;
    const record = () => {
      const greeting = document.querySelector('[data-testid="greeting"]')?.textContent ?? null;
      const cart = document.querySelector('[data-testid="cart"]')?.textContent ?? null;
      const state = JSON.stringify([document.documentElement.lang, greeting, cart]);
      if (states.at(-1) !== state) states.push(state);
    };
    new MutationObserver(record).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    document.addEventListener("DOMContentLoaded", record);
  });
  await page.goto("/uk");
  await expectPage(page, "uk");

  await hydrated(page);
  await page.getByTestId("cart-inc").click();
  await expect(page.getByTestId("cart")).toHaveText(CART.uk[1]);

  const states = (await page.evaluate(() => (window as { __states?: string[] }).__states ?? []))
    .map((state) => JSON.parse(state) as [string, string | null, string | null])
    // The parser delivers the page in pieces; judge the states that hold both rows.
    .filter(([, greeting, text]) => greeting !== null && text !== null);
  expect(
    states.map(([lang, greeting, text]) => [lang, greeting, text]),
    "every DOM state from first paint through the click",
  ).toEqual([
    ["uk", GREETING.uk, CART.uk[0]],
    ["uk", GREETING.uk, CART.uk[1]],
  ]);
});

test("c: client navigation switches the text, lang and dir in one document", async ({ page }) => {
  await watchHydration(page);
  await page.goto("/");
  await expectPage(page, "en");
  await hydrated(page);
  await page.evaluate(() => ((window as { __sameDocument?: boolean }).__sameDocument = true));

  await follow(page, "nav-about", "/about");
  await expectAbout(page, "en");

  await follow(page, "nav-home", "/");
  await expectPage(page, "en");

  await follow(page, "locale-uk", "/uk");
  await expectPage(page, "uk");
  await expect(page.getByTestId("only-en")).toHaveText(ONLY_EN.uk);

  await follow(page, "nav-about", "/uk/about");
  await expectAbout(page, "uk");

  await follow(page, "locale-ar", "/ar/about");
  await expectAbout(page, "ar");

  await follow(page, "nav-home", "/ar");
  await expectPage(page, "ar");

  await follow(page, "locale-de", "/de");
  await expectPage(page, "de");

  await follow(page, "locale-en", "/");
  await expectPage(page, "en");

  await back(page, "/de");
  await expectPage(page, "de");
  await back(page, "/ar");
  await expectPage(page, "ar");
});

test("d: a first segment outside the locales is a 404", async ({ request }) => {
  for (const target of ["/xx", "/xx/about", "/en-US", "/uk/xx"]) {
    const response = await request.get(target);
    expect(response.status(), `GET ${target}`).toBe(404);
  }
  // English is unprefixed, and `/en` is a locale like the others.
  for (const target of ["/about", "/en", "/en/about"]) {
    const response = await request.get(target);
    expect(response.status(), `GET ${target}`).toBe(200);
    expect(htmlAttribute(await response.text(), "lang"), `GET ${target}`).toBe("en");
  }
});

/** Each `<a>` of the server HTML that carries `data-testid="locale-…"`: locale → href. */
function switcherLinks(html: string): Record<string, string> {
  const links: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
    const locale = /\bdata-testid="locale-([^"]+)"/.exec(tag)?.[1];
    const href = /\bhref="([^"]*)"/.exec(tag)?.[1];
    if (locale && href !== undefined) links[locale] = href.replace(/&amp;/g, "&");
  }
  return links;
}

/** Each `<link rel="alternate">` of the server HTML: hreflang → the href's path and query. */
function alternateLinks(html: string): Record<string, string> {
  const links: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<link\b[^>]*\brel="alternate"[^>]*>/g)) {
    const lang = /\bhreflang="([^"]+)"/.exec(tag)?.[1];
    const href = /\bhref="([^"]*)"/.exec(tag)?.[1];
    if (lang && href) links[lang] = new URL(href).pathname;
  }
  return links;
}

test("d2: / sends a first visit to its locale but not a link of the site; the switcher keeps the query; the 404 is translated", async ({
  request,
}) => {
  const home = (headers: Record<string, string>) =>
    request.get("/", { headers: { "accept-language": "en", ...headers }, maxRedirects: 0 });

  const first = await home({ cookie: "comvi_locale=uk" });
  expect(first.status(), "GET / with the uk cookie").toBe(307);
  expect(first.headers()["location"], "its location").toBe("/uk");
  expect(first.headers()["vary"], "its Vary").toMatch(/cookie.*accept-language/i);

  // The switcher's `en` opened in a new tab: a request from the site itself reaches English.
  const fromSite = await home({ cookie: "comvi_locale=uk", "sec-fetch-site": "same-origin" });
  expect(fromSite.status(), "GET / with the uk cookie, from the site").toBe(200);
  expect(htmlAttribute(await fromSite.text(), "lang"), "its <html lang>").toBe("en");
  expect(fromSite.headers()["vary"], "its Vary").toMatch(/cookie.*accept-language/i);

  const about = await request.get("/uk/about?q=1");
  expect(about.status(), "GET /uk/about?q=1").toBe(200);
  const html = await about.text();
  expect(switcherLinks(html), "the switcher's links").toEqual({
    en: "/about?q=1",
    uk: "/uk/about?q=1",
    de: "/de/about?q=1",
    ar: "/ar/about?q=1",
  });
  expect(alternateLinks(html), "the alternate links").toEqual({
    en: "/about",
    uk: "/uk/about",
    de: "/de/about",
    ar: "/ar/about",
    "x-default": "/about",
  });

  const missing = await request.get("/uk/missing");
  expect(missing.status(), "GET /uk/missing").toBe(404);
  const notFound = await missing.text();
  expect(htmlAttribute(notFound, "lang"), "its <html lang>").toBe("uk");
  expect(titleText(notFound), "its <title>").toBe(flat.uk["page.not_found.title"]);
  expect(visibleText(notFound), "its heading").toContain(flat.uk["page.not_found.title"]);
  expect(alternateLinks(notFound), "a 404 has no alternate links").toEqual({});

  // A path that starts with `//` after the locale: every switcher link stays on the site,
  // never a protocol-relative `//evil.example` (the default locale's link has no prefix).
  const target = "/uk//evil.example/x";
  // A framework may answer this path without the layout (SolidStart renders no switcher
  // here); what matters is that no link it does render leaves the site.
  const offSite = switcherLinks(await (await request.get(target)).text());
  for (const [locale, href] of Object.entries(offSite))
    expect(href, `${target}: the ${locale} link`).toMatch(/^\/(?![/\\])/);
});

/** What the browser's loader was asked for, `locale:ns`, on the `failed` build. */
const requested = (page: Page) =>
  page.evaluate(async () => {
    // A load that the hydration or a switch starts calls the loader within a task.
    await new Promise((resolve) => setTimeout(resolve));
    return (window as { __requested?: string[] }).__requested;
  });

/**
 * Wait until a browser `setLocale()` has settled as `entry` (`uk:resolved`), on the `failed`
 * build. The record is written in the promise's own callback, after the switch has published
 * whatever it publishes; the check after this runs in a later task, once the binding's
 * render has gone through.
 */
async function settled(page: Page, ...entries: string[]): Promise<void> {
  await page.waitForFunction(
    (wanted) => wanted.some((e) => (window as { __settled?: string[] }).__settled?.includes(e)),
    entries,
  );
}

/** Record the browser's loader calls (`failed` build) and wait for the hydration. */
async function openFailed(page: Page, target: string): Promise<void> {
  await watchHydration(page);
  await page.addInitScript(() => {
    const w = window as { __requested?: string[]; __settled?: string[] };
    w.__requested = [];
    w.__settled = [];
  });
  await page.goto(target);
  await hydrated(page);
  await page.evaluate(() => ((window as { __sameDocument?: boolean }).__sameDocument = true));
}

test("g: a catalog that failed on the server reaches the browser as a failure, and the hydration does not ask for it", async ({
  request,
  page,
}) => {
  const response = await request.get("/uk");
  expect(response.status(), "GET /uk").toBe(200);
  const html = await response.text();
  expect(htmlAttribute(html, "lang"), "<html lang>").toBe("uk");
  expect(testIdText(html, "greeting"), "the en fallback").toBe(GREETING.en);
  // The payload's uk slot is `null`: devalue in SvelteKit, JSON in SolidStart.
  expect(html, "uk handed over as a failure").toMatch(/\buk"?:null\b/);

  await openFailed(page, "/uk");
  await expect(page.getByTestId("greeting")).toHaveText(GREETING.en);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  expect(await requested(page), "the browser's loader calls").toEqual([]);
});

test("h: a later navigation back to the failed locale retries it once, through setLocale()", async ({
  page,
}) => {
  await openFailed(page, "/uk");
  // The same locale: nothing is asked again, the fallback stays.
  await follow(page, "nav-about", "/uk/about");
  await expect(page.getByTestId("about")).toHaveText(flat.en["about.body"]);
  await follow(page, "locale-en", "/about");
  await expectAbout(page, "en");
  expect(await requested(page), "the browser's loader calls before the switch back").toEqual([]);
  // A switch to uk is an explicit retry: one request, then Ukrainian.
  await follow(page, "locale-uk", "/uk/about");
  await expectAbout(page, "uk");
  expect(await requested(page), "the browser's loader calls").toEqual(["uk:default"]);
});

test("h2: back to / before a pending switch to uk lands, the page stays English", async ({
  page,
}) => {
  await openFailed(page, "/");
  await expectPage(page, "en");
  // Hold the browser's loads: uk failed on the server, so the switch to it waits for one.
  await page.evaluate(() => {
    const w = window as { __hold?: Promise<void>; __release?: () => void; __loaded?: string[] };
    w.__loaded = [];
    w.__hold = new Promise((resolve) => (w.__release = resolve));
  });
  await follow(page, "locale-uk", "/uk");
  expect(await requested(page), "the switch to uk is loading").toEqual(["uk:default"]);
  await follow(page, "locale-en", "/");

  await page.evaluate(() => (window as { __release?: () => void }).__release?.());
  // The held load returns, and the switch to uk settles: superseded by the switch back to en,
  // it resolves `undefined` (recorded `uk:resolved`), never with an `Error`.
  await page.waitForFunction(() =>
    (window as { __loaded?: string[] }).__loaded?.includes("uk:default"),
  );
  await settled(page, "uk:resolved", "uk:failed");
  expect(
    await page.evaluate(() =>
      (window as { __settled?: string[] }).__settled?.filter((e) => e.startsWith("uk:")),
    ),
    "the overtaken switch to uk",
  ).toEqual(["uk:resolved"]);
  await expect(page).toHaveURL((url) => url.pathname === "/");
  expect(await page.locator("html").getAttribute("lang"), "<html lang> once uk settled").toBe("en");
  expect(await page.getByTestId("greeting").textContent(), "the greeting once uk settled").toBe(
    GREETING.en,
  );
  await expectPage(page, "en");
});

test("h3: a switch that failed in the browser is retried by a switch away and back", async ({
  page,
}) => {
  await openFailed(page, "/");
  await expectPage(page, "en");
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = true));
  await follow(page, "locale-uk", "/uk");
  expect(await requested(page), "the switch to uk asked once").toEqual(["uk:default"]);
  await settled(page, "uk:failed");
  expect(await page.getByTestId("greeting").textContent(), "the greeting once uk failed").toBe(
    GREETING.en,
  );
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = false));

  // The page's own links follow the locale on screen (en), so /uk/about is a link of the test's.
  await page.evaluate(() => {
    const link = Object.assign(document.createElement("a"), {
      href: "/uk/about",
      textContent: "e2e",
    });
    link.dataset.testid = "e2e-uk-about";
    document.body.append(link);
  });
  // Within the locale the layout does not run again (SvelteKit keeps the layout's data, Solid's
  // effect reads the route's locale only): nothing is asked, the fallback stays.
  await follow(page, "e2e-uk-about", "/uk/about");
  await expect(page.getByTestId("about")).toHaveText(flat.en["about.body"]);
  expect(await requested(page), "the same locale asks for nothing").toEqual(["uk:default"]);
  // A switch away and back retries.
  await follow(page, "locale-en", "/about");
  await expectAbout(page, "en");
  await follow(page, "locale-uk", "/uk/about");
  await expectAbout(page, "uk");
  expect(await requested(page), "one new request for uk").toEqual(["uk:default", "uk:default"]);
});

test("h4: a switch that failed in the browser is retried by its switcher link again", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_KIND === "solidstart",
    "a link to the URL on screen changes no route param, so SolidStart's layout does not run",
  );
  await openFailed(page, "/");
  await expectPage(page, "en");
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = true));
  await follow(page, "locale-uk", "/uk");
  await settled(page, "uk:failed");
  expect(await page.getByTestId("greeting").textContent(), "the greeting once uk failed").toBe(
    GREETING.en,
  );
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = false));

  // The switcher's uk link is the URL on screen: SvelteKit runs the layout's load again, and
  // its payload names uk, the locale whose switch failed. That payload asks again.
  await follow(page, "locale-uk", "/uk");
  await expectPage(page, "uk");
  expect(await requested(page), "one new request for uk").toEqual(["uk:default", "uk:default"]);
});

test("h5: a switch that failed in the browser shows the error, and its retry button loads it", async ({
  page,
}) => {
  await openFailed(page, "/");
  await expectPage(page, "en");
  await expect(page.getByTestId("load-error")).toHaveCount(0);
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = true));
  await follow(page, "locale-uk", "/uk");
  await settled(page, "uk:failed");
  // The page stays in the language on screen, and says so in it.
  await expect(page.getByTestId("load-error")).toContainText(flat.en["app.load_failed"]);
  await expect(page.getByTestId("load-retry")).toHaveText(flat.en["app.retry"]);
  expect(await page.getByTestId("greeting").textContent(), "the greeting once uk failed").toBe(
    GREETING.en,
  );
  expect(rawKeysIn(await page.locator("body").innerText()), "raw keys on the page").toEqual([]);
  await page.evaluate(() => ((window as { __fail?: boolean }).__fail = false));

  // The button asks for uk again, on the URL already on screen: one request, then Ukrainian.
  await page.getByTestId("load-retry").click();
  await expect(page).toHaveURL((url) => url.pathname === "/uk");
  await expect(page.getByTestId("greeting")).toHaveText(GREETING.uk);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  await expect(page.getByTestId("load-error")).toHaveCount(0);
  expect(await sameDocument(page), "the retry reloaded the page").toBe(true);
  expect(await requested(page), "one new request for uk").toEqual(["uk:default", "uk:default"]);
});

test("h6: a later payload without a key the server dropped renders without it", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_KIND === "solidstart",
    "SolidStart hands the server's catalogs over with the first document only",
  );
  await openFailed(page, "/de");
  await expect(page.getByTestId("only-en")).toHaveText(ONLY_EN.de);
  await follow(page, "locale-en", "/");
  await expectPage(page, "en");
  // The server's de catalog has lost `fallback.only_en` since the first request: the payload of
  // this navigation replaces the de catalog the browser holds, so the sentence falls back to en.
  await follow(page, "locale-de", "/de");
  await expectPage(page, "de");
  await expect(page.getByTestId("only-en")).toHaveText(ONLY_EN.en);
  expect(await requested(page), "the browser's loader calls").toEqual([]);
});

async function render(request: APIRequestContext, locale: Locale) {
  const response = await request.get(pathFor(locale));
  const html = await response.text();
  return {
    locale,
    status: response.status(),
    lang: htmlAttribute(html, "lang"),
    greeting: testIdText(html, "greeting"),
    onlyEn: testIdText(html, "only-en"),
  };
}

type Rendered = Awaited<ReturnType<typeof render>>;

const isOwn = (entry: Rendered) =>
  entry.lang === entry.locale &&
  entry.greeting === GREETING[entry.locale] &&
  entry.onlyEn === ONLY_EN[entry.locale];

/** 25 rounds of en, uk, de and ar, all in flight at once. */
async function burst(request: APIRequestContext) {
  const responses = await Promise.all(
    Array.from({ length: 25 }, () => LOCALES.map((locale) => render(request, locale))).flat(),
  );
  expect(responses).toHaveLength(100);
  expect(
    responses.filter((entry) => entry.status !== 200),
    "responses that are not a page",
  ).toEqual([]);
  return { responses, mixed: responses.filter((entry) => !isOwn(entry)) };
}

test("e: concurrent requests in four locales each render their own", async ({ request }) => {
  const { mixed } = await burst(request);
  expect(mixed, "responses rendered in another request's locale").toEqual([]);
});

test("e2: with one instance for every request, the same burst mixes locales", async ({
  request,
}) => {
  // One at a time, the shared build renders every locale right: what the
  // burst finds is a leak between requests, not a build that is wrong anyway.
  for (const locale of LOCALES) {
    const alone = await render(request, locale);
    expect(alone.status, `GET ${pathFor(locale)} alone`).toBe(200);
    expect(isOwn(alone), `GET ${pathFor(locale)} alone: ${JSON.stringify(alone)}`).toBe(true);
  }

  const { mixed } = await burst(request);
  // Each mixed response shows another locale's whole greeting, not an error or a raw key.
  expect(
    mixed.filter(
      (entry) =>
        !LOCALES.some((other) => other !== entry.locale && entry.greeting === GREETING[other]),
    ),
    "mixed responses that are not another locale's text",
  ).toEqual([]);
  expect(
    mixed.length,
    "the shared-instance build rendered every response in its own locale, so step e proves nothing",
  ).toBeGreaterThan(0);
});
