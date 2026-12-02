import { D1_TEXT, builtText, expect, test } from "./nuxt-variant.helpers";

/**
 * Lot D1 (5.4): the domains variants whose checks are HTTP only (in run.mjs: `trustForwardedHost`,
 * and `never` with domains). The build carries the domains code (the zero-bytes control).
 */
test("D1 (5.12): the domains code is in the client and server build", () => {
  const dir = process.env.E2E_APP_DIR!;
  expect(builtText(dir, "client")).toMatch(D1_TEXT.hosts);
  expect(builtText(dir, "server")).toMatch(D1_TEXT.links);
});

test("D2: in the browser, b's German page; the fr link crosses to c's home and lands in French", async ({
  page,
}) => {
  const port = new URL(process.env.E2E_BASE_URL!).port;
  const home = (x: string) => `https://${x}.localhost:${port}`;
  await page.goto(`${home("b")}/ueber-uns`);
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  await expect(page.getByTestId("link-fr")).toHaveAttribute(
    "href",
    /^https:\/\/c\.localhost:\d+\//,
  );
  await page.getByTestId("link-fr").click();
  await expect(page).toHaveURL(new RegExp(`^${home("c").replace(/\./g, "\\.")}/`));
  await expect(page.locator("html")).toHaveAttribute("lang", "fr-FR");
});
