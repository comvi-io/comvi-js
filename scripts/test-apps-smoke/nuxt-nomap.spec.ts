import { enter, expect, expectNoD1Code, hydrated, push, test } from "./nuxt-variant.helpers";

/**
 * Lot C1 fix S2 on a production build of `test-apps/nuxt4` with `COMVI_E2E_NOMAP=1` (no
 * `comvi.pathnames`): `useLocaleParams` on `/post/[slug]` merges the locale's slug over the
 * route's params, through the router.
 */
test("M1: the server HTML: the page's switch and hreflang name the translated slug", async () => {
  const { html, statuses } = await enter("/post/hello");
  expect(statuses).toEqual([200]);
  expect(html).toMatch(
    /data-testid="page-switch-de"[^>]*href="\/de\/post\/hallo"|href="\/de\/post\/hallo"[^>]*data-testid="page-switch-de"/,
  );
  expect(html).toContain(
    '<link rel="alternate" hreflang="de" href="https://example.com/de/post/hallo">',
  );
  expect(html).toContain(
    '<link rel="alternate" hreflang="uk" href="https://example.com/uk/post/pryvit">',
  );
});

test("M2: in a browser: the layout's switch after hydration, the switch lands, another post keeps none", async ({
  page,
}) => {
  await page.goto("/post/hello");
  await hydrated(page);
  await expect(page.getByTestId("switch-de")).toHaveAttribute("href", "/de/post/hallo");
  await page.getByTestId("switch-de").click();
  await expect(page).toHaveURL(/\/de\/post\/hallo$/);
  await expect(page.getByTestId("page-mark")).toHaveText('{"slug":"hallo"}');
  await push(page, "/de/post/other");
  await expect(page.getByTestId("page-mark")).toHaveText('{"slug":"other"}');
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/uk/post/other");
});

test("M3: `definePageMeta({ localeParams })` without a map: the layout's switch in the server HTML", async () => {
  const { html } = await enter("/entry/hello");
  expect(html).toMatch(
    /data-testid="switch-de"[^>]*href="\/de\/entry\/hallo"|href="\/de\/entry\/hallo"[^>]*data-testid="switch-de"/,
  );
});

test("D1 (5.12): no code of comvi.domains or comvi.alternateLinks in the client or server build", () => {
  expectNoD1Code(process.env.E2E_APP_DIR!);
});
