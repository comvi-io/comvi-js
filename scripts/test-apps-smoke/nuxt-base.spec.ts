import { cookieOf, enter, expect, hydrated, test } from "./nuxt-variant.helpers";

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

test("B2 (COMVI-12): the layout's switch in the server HTML names the translated slug under the base path, and hydration keeps it", async ({
  page,
}) => {
  const mismatches: string[] = [];
  page.on("console", (m) => /mismatch/i.test(m.text()) && mismatches.push(m.text()));
  const { html, statuses } = await enter("/shop/en/post/hello");
  expect(statuses).toEqual([200]);
  expect(html).toMatch(
    /data-testid="switch-de"[^>]*href="\/shop\/de\/beitrag\/hallo"|href="\/shop\/de\/beitrag\/hallo"[^>]*data-testid="switch-de"/,
  );
  await page.goto("/shop/en/post/hello");
  await hydrated(page);
  expect(mismatches).toEqual([]);
  await expect(page.getByTestId("switch-de")).toHaveAttribute("href", "/shop/de/beitrag/hallo");
});
