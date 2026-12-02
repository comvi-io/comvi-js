import { cookieOf, enter, expect, hydrated, push, test } from "./nuxt-variant.helpers";

/**
 * Lot C1 fix S4/S5 on a production build of `test-apps/nuxt4` with `COMVI_E2E_ALL=1`
 * (`redirectOn: "all"`; `/promo` is `{ de: false, uk: "/akciya" }`): the reselection.
 */
test("A1: a reselection writes no cookie: /promo with a de cookie is the English page, the cookie stays de", async () => {
  const r = await enter("/promo", { cookie: "comvi_locale=de", "sec-fetch-dest": "document" });
  expect([r.statuses, r.page, r.cookies]).toEqual([[200], "/promo", []]);
});

test("A2 (owner 02.12): a reselection to a prefixed URL: neither its 307 nor the follow-up request writes a cookie; the next page is German again", async () => {
  const r = await enter("/promo", {
    cookie: "comvi_locale=de",
    "accept-language": "uk",
    "sec-fetch-dest": "document",
  });
  expect([r.statuses, r.final, r.page]).toEqual([[307, 200], "/uk/akciya", "/promo"]);
  // The page has no German URL: the document the browser receives keeps the de cookie.
  expect(r.cookies).toEqual([]);
  // The next document load, with the cookie the browser still holds.
  const next = await enter("/about", { cookie: "comvi_locale=de", "sec-fetch-dest": "document" });
  expect([next.statuses, next.final]).toEqual([[307, 200], "/de/ueber-uns"]);
});

test("A5 (owner 02.12): a client navigation to a page with no URL in the cookie's locale writes nothing", async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: "comvi_locale", value: "de", url: process.env.E2E_BASE_URL! }]);
  await page.goto("/de/plurals");
  await hydrated(page);
  await push(page, "/uk/akciya");
  await expect(page).toHaveURL(/\/uk\/akciya$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  expect(await cookieOf(page)).toBe("de");
});

test("A3 (fix S4): Accept-Language de,uk;q=0.5 with de switched off: the next match among the others, never the default", async () => {
  // The app has de-AT too: the header's `de` matches it before uk (the shared matcher's rule).
  const r = await enter("/promo", {
    "accept-language": "de,uk;q=0.5",
    "sec-fetch-dest": "document",
  });
  expect([r.statuses, r.final]).toEqual([[307, 200], "/de-AT/promo"]);
  // (Skipping the whole source, as before fix S4, gave the default: 200 at /promo.)
});

test("A4: a client navigation that reselects writes no cookie", async ({ page }) => {
  await page
    .context()
    .addCookies([{ name: "comvi_locale", value: "de", url: process.env.E2E_BASE_URL! }]);
  await page.goto("/de/plurals");
  await hydrated(page);
  await push(page, "/promo");
  await expect(page).toHaveURL(/\/promo$/);
  await expect(page.getByTestId("page-mark")).toHaveAttribute("data-page", "/promo");
  expect(await cookieOf(page)).toBe("de");
});

test("A6 (orchestrator 02.12): the switcher between two locales of the same page writes the cookie; the next page opened is Ukrainian", async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: "comvi_locale", value: "de", url: process.env.E2E_BASE_URL! }]);
  // /promo has no German URL: the reselection shows it in English, the cookie stays de (A1)
  await page.goto("/promo");
  await hydrated(page);
  expect(await cookieOf(page)).toBe("de");
  await page.getByTestId("switch-uk").click();
  await expect(page).toHaveURL(/\/uk\/akciya$/);
  expect(await cookieOf(page)).toBe("uk");
  await page.goto("/about");
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
});
