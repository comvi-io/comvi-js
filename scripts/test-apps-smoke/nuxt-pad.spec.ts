import { D1_TEXT, builtText, cookieOf, expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Lot D1 (5.11, 5.9) on a production build of `test-apps/nuxt4` with `COMVI_E2E_PAD=1`:
 * `localePrefix: "prefix-and-default"` and `alternateLinks: { origin: "https://example.com" }`.
 */
test("P1: links are unprefixed for the default; the switch to it names its prefix and lands without a redirect", async ({
  page,
}) => {
  await page.goto("/de/ueber-uns");
  await hydrated(page);
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", "/en/about");
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/de");
  await page.getByTestId("switch-en").click();
  await expect(page).toHaveURL(/\/en\/about$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  expect(await cookieOf(page)).toBe("en");
  // the page of the default's prefixed URL links unprefixed
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://example.com/about",
  );
});

test("P2 (5.12): alternateLinks without domains: the Link writer on the server only, no hosts code in the browser", () => {
  const dir = process.env.E2E_APP_DIR!;
  const client = builtText(dir, "client");
  expect(client).not.toMatch(D1_TEXT.links);
  expect(client).not.toMatch(D1_TEXT.hosts);
  expect(builtText(dir, "server")).toMatch(D1_TEXT.links);
});

test("P3: a direct entry at the default's prefixed URL stays there in the browser; its links and canonical are unprefixed", async ({
  page,
}) => {
  await page.goto("/en/about");
  await hydrated(page);
  await expect(page).toHaveURL(/\/en\/about$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://example.com/about",
  );
});
