import fs from "node:fs";
import path from "node:path";
import { test as base, expect, request as http, type Page } from "@playwright/test";
import { expectNoD1Code } from "./nuxt-variant.helpers";

/**
 * Lot C1: `localePrefix: "never"` with `comvi.pathnames` (routing contract 5.10) on a production
 * build of `test-apps/nuxt4` with `COMVI_E2E_NEVER=1` (the `nuxt4-never` stand of `run.mjs`).
 * The map: `/about` (de `/ueber-uns`, fr `/a-propos`), `/blog/[slug]` (de and fr
 * `/artikel/[slug]`), `/internal` outside i18n, `/post/[slug]` (de `/beitrag/[slug]`, its slug
 * named per locale by `useLocaleParams`). Every test fails on a console error or warning.
 */
const BASE = process.env.E2E_BASE_URL;
if (!BASE) throw new Error("E2E_BASE_URL is not set — run this through `pnpm test-apps:smoke`.");

const test = base.extend<{ errors: string[] }>({
  context: async ({ browser }, use) => {
    const context = await browser.newContext({ timezoneId: "UTC", locale: "en-US" });
    await use(context);
    await context.close();
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (/^Failed to load resource: the server responded with a status of 404/.test(m.text()))
          return;
        if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "console errors and warnings, uncaught errors").toEqual([]);
    },
    { auto: true },
  ],
});

const UK = JSON.parse(
  fs.readFileSync(path.join(process.env.E2E_LOCALES_DIR!, "uk.json"), "utf8"),
) as Record<string, string>;

const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);
const markOf = (html: string) =>
  [...html.matchAll(/data-page="([^"]*)" data-testid="page-mark"[^>]*>([^<]*)</g)].pop()?.[1] ??
  null;
const cookieOf = async (page: Page) =>
  (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;

/** A direct entry from a fresh client (no cookie jar), every redirect followed by hand. */
async function enter(_: unknown, url: string, headers: Record<string, string> = {}) {
  const request = await http.newContext({ baseURL: BASE });
  const statuses: number[] = [];
  const cookies: string[] = [];
  let cookie = headers.cookie;
  for (;;) {
    const r = await request.get(url, {
      headers: { "accept-language": "en", ...headers, ...(cookie ? { cookie } : {}) },
      maxRedirects: 0,
    });
    statuses.push(r.status());
    for (const h of r.headersArray())
      if (h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale=")) {
        cookies.push(h.value.split(";")[0]!);
        cookie = h.value.split(";")[0]!;
      }
    if (r.status() !== 307 || statuses.length > 4) {
      const html = await r.text();
      await request.dispose();
      return { statuses, final: url, cookies, page: markOf(html), html };
    }
    url = new URL(r.headers()["location"]!, new URL(url, BASE)).pathname;
  }
}

test("N1: direct entry: the slug's locale, a cookie over the slug, the prefix removed, outside i18n, k codes k redirects", async ({
  request,
}) => {
  const rows: Array<[string, Record<string, string>, number[], string, string[]]> = [
    // a first visit: the slug names the locale before Accept-Language
    ["/ueber-uns", { "accept-language": "fr" }, [200], "/ueber-uns", ["comvi_locale=de"]],
    // a shared template is no slug: Accept-Language decides
    ["/artikel/x", { "accept-language": "fr" }, [200], "/artikel/x", ["comvi_locale=fr"]],
    // the cookie is the user's choice: one redirect to its URL
    ["/artikel/x", { cookie: "comvi_locale=en" }, [307, 200], "/blog/x", []],
    // the transit URL of a switch: the prefix selects the locale and is removed
    ["/de/about", { cookie: "comvi_locale=en" }, [307, 200], "/ueber-uns", ["comvi_locale=de"]],
    // outside i18n: served, nothing written; 404 with a prefix
    ["/internal", { cookie: "comvi_locale=de" }, [200], "/internal", []],
    ["/de/internal", {}, [404], "/de/internal", []],
    // named limit: one leading code removed per middleware run. On a direct entry Nuxt's server
    // router follows the middleware's own redirects inside the request: ONE HTTP 307, with the
    // locale of the last code (the matrix row counts the runs: two).
    ["/de/en/blog/x", {}, [307, 200], "/blog/x", ["comvi_locale=en"]],
  ];
  for (const [url, headers, statuses, final, cookies] of rows) {
    const r = await enter(request, url, headers);
    expect({ url, statuses: r.statuses, final: r.final, cookies: r.cookies }).toEqual({
      url,
      statuses,
      final,
      cookies,
    });
  }
  expect((await enter(request, "/ueber-uns")).page).toBe("/about");
  expect((await enter(request, "/internal")).page).toBe("/internal");
});

test("N1b: a layout inside a layout keeps its page renamed at the leaf: /deep/cart/zahlen is the German pay page", async ({
  request,
}) => {
  for (const [url, page] of [
    ["/deep/cart/zahlen", "/deep/cart/pay"],
    ["/deep/cart/pay", "/deep/cart/pay"],
    ["/deep/cart", "/deep/cart"],
    ["/deep", "/deep"],
  ] as const) {
    const r = await enter(request, url);
    expect({ url, final: r.final, page: r.page }).toEqual({ url, final: url, page });
  }
});

test("N2: the head under never: the canonical only, each locale's own path", async ({
  request,
}) => {
  const html = (await enter(request, "/ueber-uns")).html;
  expect(html).toContain('<link rel="canonical" href="https://example.com/ueber-uns">');
  expect(html).not.toContain('rel="alternate"');
  expect((await enter(request, "/internal")).html).not.toContain('rel="canonical"');
});

test("N3: in a browser: the switch carries the prefix to the translated slug and lands on its URL; the cookie follows", async ({
  page,
}) => {
  await page.goto("/post/hello");
  await hydrated(page);
  await expect(page.getByTestId("switch-de")).toHaveAttribute("href", "/de/beitrag/hallo");
  await page.getByTestId("switch-de").click();
  await expect(page).toHaveURL(/\/beitrag\/hallo$/);
  await expect(page.getByTestId("page-mark")).toHaveText('{"slug":"hallo"}');
  expect(await cookieOf(page)).toBe("de");
  // A client navigation to another locale's URL: one redirect to this locale's.
  await page.evaluate(async () => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    await app.config.globalProperties.$router.push("/about");
  });
  await expect(page).toHaveURL(/\/ueber-uns$/);
  await expect(page.getByTestId("page-mark")).toHaveAttribute("data-page", "/about");
});

test("N4: under never a direct setLocale() changes the text, <html lang> and the cookie; the URL stays", async ({
  page,
}) => {
  await page.goto("/");
  await hydrated(page);
  await expect(page.getByTestId("nav-locale")).toHaveText("en");
  await page.getByTestId("direct-uk").click();
  await expect(page.getByTestId("nav-locale")).toHaveText("uk");
  await expect(page.getByTestId("title")).toHaveText(UK["home.title"]);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  await expect.poll(() => cookieOf(page)).toBe("uk");
  expect(page.url()).toBe(`${BASE}/`);
});

test("D1 (5.12): no code of comvi.domains or comvi.alternateLinks in the client or server build", () => {
  expectNoD1Code(process.env.E2E_APP_DIR!);
});
