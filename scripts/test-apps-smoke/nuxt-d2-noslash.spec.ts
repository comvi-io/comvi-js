import { expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Fix N9 on the `nuxt4-d2-noslash` stand (the D2 app with the layer's `trailingSlash: false`):
 * a link in the browser goes to the URL without the slash, with no document request.
 */
test("5.7 false: following a link lands on the URL without the slash", async ({ page }) => {
  await page.goto("/de/ueber-uns/");
  await hydrated(page);
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/de");
  const requests: string[] = [];
  page.on("request", (q) => q.isNavigationRequest() && requests.push(new URL(q.url()).pathname));
  await page.getByTestId("nav-home").click();
  await expect(page).toHaveURL(/\/de$/);
  expect(requests).toEqual([]);
});
