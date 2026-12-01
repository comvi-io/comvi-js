import { cookieOf, expect, expectNoD1Code, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Lot D1 (5.6) on a production build of `test-apps/nuxt4` with `COMVI_E2E_PREFIXES=1`:
 * `localePrefixes: { "de-AT": "/at", uk: "/v1.ua" }`.
 */
test("X1: every public URL writes the prefix; the switch lands; the cookie keeps the code", async ({
  page,
}) => {
  await page.goto("/about");
  await hydrated(page);
  await expect(page.getByTestId("switch-de-AT")).toHaveAttribute("href", "/at/about");
  await expect(page.getByTestId("link-uk")).toHaveAttribute("href", "/v1.ua/admin");
  await page.getByTestId("switch-de-AT").click();
  await expect(page).toHaveURL(/\/at\/about$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "de-AT");
  expect(await cookieOf(page)).toBe("de-AT");
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/at");
});

test("X2 (5.12): custom prefixes need none of the domains or Link code", () => {
  expectNoD1Code(process.env.E2E_APP_DIR!);
});
