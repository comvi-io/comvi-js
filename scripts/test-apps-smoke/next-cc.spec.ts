import { test as base, expect } from "@playwright/test";

/**
 * The not-found pages of `test-apps/next16-cc` (Cache Components, as create-next-app@16 sets it
 * up), run by `run.mjs` after its HTTP checks:
 * - the ROOT 404 (`app/global-not-found.tsx`, `experimental.globalNotFound`) for a URL no route
 *   matches, under a locale and outside every locale: its own single `<html lang dir>`, the text
 *   of its own `getI18n()`;
 * - `app/[locale]/not-found.tsx`, a Client Component with `useI18n()`, for `notFound()` inside
 *   `[locale]` (the runner checks that the segment's pages stay static beside it).
 * Every test fails on a `console.error`, an uncaught error or a hydration warning, but for the
 * 404 document's own resource line.
 */

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      // the 404 document's own line, once per 404 page load
      const own = /Failed to load resource: the server responded with a status of 404/;
      expect(
        errors.filter((e) => !own.test(e)),
        "console errors, uncaught errors or hydration warnings",
      ).toEqual([]);
    },
    { auto: true },
  ],
});

const UK = "Сторінку не знайдено";
const EN = "Page not found";

for (const [url, lang, title] of [
  ["/uk/nope", "uk", UK],
  ["/nope", "en", EN],
  ["/uk/blog/a/b", "uk", UK],
  ["/xx", "en", EN],
] as const) {
  test(`the root 404 of ${url}: 404, one <html lang="${lang}" dir="ltr">, its text in the server HTML and on screen`, async ({
    page,
    errors,
  }) => {
    const response = await page.goto(url);
    expect(response?.status()).toBe(404);
    const html = await response!.text();
    expect(html.match(/<html\b[^>]*>/g)).toEqual([`<html lang="${lang}" dir="ltr">`]);
    expect(html).toContain(`<h1 data-testid="not-found">${title}</h1>`);
    await expect(page.getByTestId("not-found")).toHaveText(title);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    // a hydration warning arrives after the text is on screen
    await page.waitForLoadState("load");
    await page.waitForTimeout(500);
    expect(errors.filter((e) => !/status of 404/.test(e))).toEqual([]);
    expect(errors.length, "the 404 document's own resource line, once").toBeLessThanOrEqual(1);
  });
}

test("notFound() inside [locale]: the segment's client not-found, in the page's locale", async ({
  page,
  request,
}) => {
  // An id no build or earlier request rendered. Next's own behaviour under Cache Components
  // (16.4.5; the cold pass saw it on 16.5): the server HTML of such a URL is an empty error
  // shell (`<html id="__next_error__">`), 200 on the first request and 404 on later ones, and
  // the browser draws the not-found.
  const url = `/uk/items/x${Date.now()}`;
  const response = await page.goto(url);
  expect([200, 404]).toContain(response?.status());
  await expect(page.getByTestId("locale-not-found")).toHaveText(UK);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
  await page.waitForTimeout(500);
  // the same URL again: a 404, and the same not-found in the browser
  expect((await request.get(url)).status()).toBe(404);
  const reload = await page.goto(url);
  expect(reload?.status()).toBe(404);
  await expect(page.getByTestId("locale-not-found")).toHaveText(UK);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk");
  await page.waitForTimeout(500);
});

test("a client navigation to notFound() inside [locale] shows the segment's not-found in the locale", async ({
  page,
}) => {
  await page.goto("/uk/items/1");
  await expect(page.getByTestId("item")).toHaveText("Товар 1");
  await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
  // a full page load would drop this
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  await page.getByTestId("missing-link").click();
  await expect(page.getByTestId("locale-not-found")).toHaveText(UK);
  await expect(page).toHaveURL(/\/uk\/items\/missing$/);
  expect(
    await page.evaluate(() => (window as unknown as { __spa?: number }).__spa),
    "a client navigation, not a page load",
  ).toBe(1);
});
