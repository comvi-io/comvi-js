import { test as base, expect, type APIResponse, type Page } from "@playwright/test";

/**
 * Lot D2 scenarios on the VARIANT build of `test-apps/next` (Next 15) and `test-apps/next16`
 * (Next 16), served by `run.mjs` after the main scenarios: next.config `trailingSlash: true` and
 * `basePath: "/base"`, the routing's `trailingSlash: true`, the middleware's
 * `redirectStatusCode: 308`. What they show in a real app:
 *
 * - 5.7: Next's own trailing slash and ours agree, so a generated URL takes no extra hop
 *   (Next's own 308 only where a URL without the slash is typed); every `Location`, link,
 *   canonical and hreflang carry the slash and, through `metadataBase`, the base path; the 404 rewrite, the page
 *   outside i18n and the inert link keep working;
 * - 5.9: a redirect whose locale is the path's and that writes no cookie is 308; the others 307;
 *   after the browser cached the 308, the named switch still writes its locale;
 * - 5.1: `createRedirect` in a Server Component, a Server Action and a Route Handler: the final
 *   URL, the status, Next's base path, no cookie written by the redirect itself.
 *
 * Every test fails on a `console.error`, an uncaught error or a hydration warning.
 */
const BASE = "/base";

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "console errors, uncaught errors or hydration warnings").toEqual([]);
    },
    { auto: true },
  ],
});

const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);
const doc = { "sec-fetch-dest": "document", "accept-language": "en" };
const at = (r: APIResponse) => {
  const location = r.headers()["location"];
  return location === undefined
    ? null
    : new URL(location, "http://x").pathname + new URL(location, "http://x").search;
};
const cookieOf = (r: APIResponse) =>
  r
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value);

test("5.7 + 5.9: a generated URL takes no extra hop; the path-locale redirect is 308, its Location with the base path and the slash", async ({
  request,
}) => {
  // the canonical spelling in German, cookie de: the middleware's own redirect, no cookie: 308
  const first = await request.get(`${BASE}/de/p/about/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect(first.status()).toBe(308);
  expect(at(first)).toBe(`${BASE}/de/p/ueber-uns/`);
  expect(cookieOf(first)).toEqual([]);
  // requested again: the page, no hop at all (neither Next's slash redirect nor ours)
  const second = await request.get(at(first)!, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect(second.status()).toBe(200);
  const html = await second.text();
  // canonical and hreflang carry the slash; the base path comes from the app's `metadataBase`
  // (`https://example.com/base` in this build), whose pathname Next joins: Comvi adds none to a
  // path (routing contract 2.5)
  expect(html).toContain(`<link rel="canonical" href="https://example.com${BASE}/de/p/ueber-uns/"`);
  expect(html).toMatch(/hrefLang="en" href="https:\/\/example\.com\/base\/p\/about\/"/i);
  // a <Link> in the server HTML: the base path (Next's) once and the slash (ours)
  expect(html).toContain(`href="${BASE}/de/p/artikel/hello/"`);
  // Next's own slash redirect is a separate 308 only for a URL typed without the slash
  const typed = await request.get(`${BASE}/de/p/ueber-uns`, { maxRedirects: 0, headers: doc });
  expect(typed.status()).toBe(308);
  expect(at(typed)).toBe(`${BASE}/de/p/ueber-uns/`);
});

test("5.7: the dot rule on real Next: a slug with a dot gets no slash, and Next takes no hop", async ({
  request,
}) => {
  const first = await request.get(`${BASE}/de/p/readme/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect([first.status(), at(first)]).toEqual([308, `${BASE}/de/p/liesmich.json`]);
  const page = await request.get(at(first)!, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect(page.status()).toBe(200);
});

test("5.9: a prefix-keeping path-locale redirect writes no cookie and is 308 for every client (S2); the other classes stay 307", async ({
  request,
  playwright,
}) => {
  // S2: another cookie (en) and the path naming de: the redirect keeps the prefix, so it
  // writes no cookie and is 308; its target, the German page, records de
  const other = await request.get(`${BASE}/de/p/about/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=en" },
  });
  expect([other.status(), cookieOf(other)]).toEqual([308, []]);
  const target = await request.get(at(other)!, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=en" },
  });
  expect(target.status()).toBe(200);
  expect(cookieOf(target).join()).toContain("comvi_locale=de");
  // a client with no cookie and no Sec-Fetch-Dest (curl, a crawler): a fresh context, no jar
  const fresh = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  const bare = await fresh.get(`${BASE}/de/p/about/`, {
    maxRedirects: 0,
    headers: { "accept-language": "en" },
  });
  expect([bare.status(), at(bare), cookieOf(bare)]).toEqual([308, `${BASE}/de/p/ueber-uns/`, []]);
  await fresh.dispose();
  // the default locale's prefix dropped (the named switch), no cookie written this time
  const drops = await request.get(`${BASE}/en/p/about/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=en" },
  });
  expect([drops.status(), at(drops)]).toEqual([307, `${BASE}/p/about/`]);
  // the root, the locale from the cookie
  const root = await request.get(`${BASE}/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect([root.status(), at(root)]).toEqual([307, `${BASE}/de/`]);
  // the implied default of an unprefixed path, another locale's slug: 308, no cookie
  const implied = await request.get(`${BASE}/p/ueber-uns/`, { maxRedirects: 0, headers: doc });
  expect([implied.status(), at(implied), cookieOf(implied)]).toEqual([308, `${BASE}/p/about/`, []]);
});

test("5.9: with the app's own detector every redirect is 307 and private, whatever redirectStatusCode says", async ({
  request,
}) => {
  // The detector answering nothing leaves the prefix's de (/de/p/about is /de/p/ueber-uns);
  // naming en sends the same URL to the English page: one URL, two answers, neither cacheable.
  for (const [detector, target] of [
    ["none", `${BASE}/de/p/ueber-uns/`],
    ["en", `${BASE}/p/about/`],
  ] as const) {
    const r = await request.get(`${BASE}/de/p/about/`, {
      maxRedirects: 0,
      headers: { ...doc, "x-e2e-detector": detector },
    });
    expect([detector, r.status(), at(r)]).toEqual([detector, 307, target]);
    const cache = r.headers()["cache-control"] ?? "";
    expect(cache).toMatch(/\bprivate\b/);
    expect(cache).toMatch(/\bno-store\b/);
  }
});

test("5.7: the 404 rewrite, the page outside i18n and the inert link under the base path and the slash", async ({
  request,
  page,
}) => {
  const off = await request.get(`${BASE}/de/p/only/`, { maxRedirects: 0, headers: doc });
  expect(off.status()).toBe(404);
  const outside = await request.get(`${BASE}/outside/`, { maxRedirects: 0, headers: doc });
  expect(outside.status()).toBe(200);
  expect(cookieOf(outside)).toEqual([]);
  await page.goto(`${BASE}/p/only/`);
  await hydrated(page);
  const de = page.getByTestId("switch-de");
  await expect(de).toHaveAttribute("aria-disabled", "true");
  expect(await de.getAttribute("href")).toBeNull();
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", `${BASE}/uk/p/only/`);
});

test("5.9: after the browser cached a 308, the named switch still writes its locale", async ({
  page,
  context,
}) => {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  await context.addCookies([{ name: "comvi_locale", value: "de", url: origin }]);
  const first = await page.goto(`${BASE}/de/p/about/`);
  expect(page.url()).toMatch(new RegExp(`${BASE}/de/p/ueber-uns/$`));
  expect(
    await first!
      .request()
      .redirectedFrom()!
      .response()
      .then((r) => r!.status()),
  ).toBe(308);
  await hydrated(page);
  await page.getByTestId("switch-en").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/p/about/$`));
  await hydrated(page);
  await expect(page.getByTestId("nav-locale")).toHaveText("en");
  expect((await context.cookies()).find((c) => c.name === "comvi_locale")?.value).toBe("en");
  // the cached 308 still goes to German, and the German page records German again
  await page.goto(`${BASE}/de/p/about/`);
  await expect(page).toHaveURL(new RegExp(`${BASE}/de/p/ueber-uns/$`));
  await hydrated(page);
  await expect(page.getByTestId("nav-locale")).toHaveText("de");
  expect((await context.cookies()).find((c) => c.name === "comvi_locale")?.value).toBe("de");
});

test("5.1: createRedirect in a Server Component and a Route Handler: Next's base path, the slash, 307, no cookie of its own", async ({
  request,
}) => {
  const sc = await request.get(`${BASE}/de/r/`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect([sc.status(), at(sc), cookieOf(sc)]).toEqual([307, `${BASE}/de/p/ueber-uns/`, []]);
  // A Route Handler: Next does not add the base path to `redirect()`'s URL there, its own
  // `redirect` included (`?plain`): the same named limit, pinned so a Next change shows.
  const route = await request.get(`${BASE}/api/r/`, { maxRedirects: 0, headers: doc });
  expect([route.status(), at(route), cookieOf(route)]).toEqual([307, "/de/p/ueber-uns/", []]);
  const plain = await request.get(`${BASE}/api/r/?plain`, { maxRedirects: 0, headers: doc });
  expect([plain.status(), at(plain)]).toEqual([307, "/de/p/ueber-uns"]);
  // forcePrefix: the named switch's URL; the middleware records en and sends it to the public URL
  const force = await request.get(`${BASE}/de/r/?force=en`, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect([force.status(), at(force), cookieOf(force)]).toEqual([307, `${BASE}/en/p/about/`, []]);
  const recorded = await request.get(at(force)!, {
    maxRedirects: 0,
    headers: { ...doc, cookie: "comvi_locale=de" },
  });
  expect([recorded.status(), at(recorded)]).toEqual([307, `${BASE}/p/about/`]);
  expect(cookieOf(recorded).join()).toContain("comvi_locale=en");
});

test("5.1: createRedirect in a Server Action lands on the localized URL; the action writes no cookie", async ({
  page,
}) => {
  await page.goto(`${BASE}/de/r/action/`);
  await hydrated(page);
  const action = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByTestId("redirect-action").click();
  const response = await action;
  expect(
    (await response.headersArray()).filter((h) => h.name.toLowerCase() === "set-cookie"),
  ).toEqual([]);
  await expect(page).toHaveURL(new RegExp(`${BASE}/de/p/ueber-uns/$`));
});
