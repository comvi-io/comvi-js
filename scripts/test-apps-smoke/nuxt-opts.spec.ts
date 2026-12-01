import { cookieOf, expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Review R2d stands on a production build with `COMVI_E2E_OPTS=1`: `localeCookie: false`, the
 * detection options, `definePageMeta` route fields and `ssr: false` on `/plurals`, in a browser.
 */
test("O1: a switch records nothing with localeCookie false; a route rendered in the browser only is translated there", async ({
  page,
}) => {
  await page.goto("/de/ueber-uns");
  await hydrated(page);
  await page.getByTestId("switch-uk").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  expect(await cookieOf(page)).toBeUndefined();
  await page.goto("/de/plurals");
  await expect(page.getByTestId("plural-1")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
});

test("O2: the definePageMeta page in the browser: a switch keeps its path", async ({ page }) => {
  await page.goto("/de/meta-page");
  await hydrated(page);
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/uk/meta-page");
});
