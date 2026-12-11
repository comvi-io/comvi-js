import { cookieOf, expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Review R2d S3 on a production build of `test-apps/nuxt4` (and `nuxt`) with `COMVI_E2E_BASE=1`:
 * `app.baseURL: "/shop/"`, `localePrefix: "always"`. In the browser: the links carry the base,
 * a switch lands under it and records the locale.
 */
test("B1: a switch under the base path lands on the translated URL under the base", async ({
  page,
}) => {
  await page.goto("/shop/de/ueber-uns");
  await hydrated(page);
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", "/shop/en/about");
  await page.getByTestId("switch-en").click();
  await expect(page).toHaveURL(/\/shop\/en\/about$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  expect(await cookieOf(page)).toBe("en");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://example.com/shop/en/about",
  );
});
