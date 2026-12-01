import { expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Review R5 F-NUXT-1 on a production build with `COMVI_E2E_README=1`: the README's Setup loader
 * (a static import per catalog) loads the catalogs the browser asks for after hydration too.
 */
test("R1: a switch in the browser loads the next locale's catalog through the README's loader", async ({
  page,
}) => {
  await page.goto("/uk");
  await hydrated(page);
  await page.getByTestId("switch-de").click();
  await expect(page).toHaveURL(/\/de$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  await expect(page.getByTestId("nav-home")).toHaveText("Startseite");
});
