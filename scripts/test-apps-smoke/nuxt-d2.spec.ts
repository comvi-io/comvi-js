import { request as http } from "@playwright/test";
import {
  BASE,
  cookieOf,
  expect,
  expectNoD1Code,
  hydrated,
  markOf,
  test,
} from "./nuxt-variant.helpers";

/**
 * Lot D2 on a production build of the Nuxt apps with `COMVI_E2E_D2=1` (the `*-d2` stands): the
 * app extends `./layer`, which gives the i18n factory, the page `/layered` and the module
 * options `trailingSlash: true` and `redirectStatusCode: 308` (5.7, 5.9, 5.10).
 */

/** A direct entry from a fresh client, every redirect (any 30x) followed by hand. */
async function follow(url: string, headers: Record<string, string> = {}) {
  const request = await http.newContext({ baseURL: BASE });
  const hops: [number, string][] = [];
  const cookies: string[] = [];
  let cookie = headers.cookie;
  for (;;) {
    const r = await request.get(url, {
      headers: {
        "accept-language": "en",
        "sec-fetch-dest": "document",
        ...headers,
        ...(cookie ? { cookie } : {}),
      },
      maxRedirects: 0,
    });
    hops.push([r.status(), url]);
    for (const h of r.headersArray())
      if (h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale=")) {
        cookies.push(`${r.status()} ${h.value.split(";")[0]!}`);
        cookie = h.value.split(";")[0]!;
      }
    if (r.status() < 300 || r.status() >= 400 || hops.length > 4) {
      const html = await r.text();
      await request.dispose();
      return { hops, cookies, page: markOf(html), html };
    }
    url = new URL(r.headers()["location"]!, new URL(url, BASE)).pathname;
  }
}

test("5.9 + 5.7: without a cookie the path-locale redirect is one 308 to the slashed URL; the page's own load writes the cookie", async () => {
  const r = await follow("/de/about");
  expect(r.hops).toEqual([
    [308, "/de/about"],
    [200, "/de/ueber-uns/"],
  ]);
  // The 308 carries no Set-Cookie (Nuxt answered it from the run that followed it in the same
  // request); the browser's request for the Location records de.
  expect(r.cookies).toEqual(["200 comvi_locale=de"]);
  expect(r.page).toBe("/about");
});

test("5.7: every link in the server HTML carries the slash; following one takes no extra hop", async ({
  page,
}) => {
  const r = await follow("/de/ueber-uns/");
  // <NuxtLinkLocale to="/"> in German, the switch to English (a named switch: its prefix).
  expect(r.html).toMatch(/<a href="\/de\/"[^>]*data-testid="nav-home"/);
  expect(r.html).toMatch(/<a href="\/en\/about\/"[^>]*data-testid="switch-en"/);
  await page.goto("/de/ueber-uns/");
  await hydrated(page);
  const requests: string[] = [];
  page.on("request", (q) => q.isNavigationRequest() && requests.push(new URL(q.url()).pathname));
  await page.getByTestId("nav-home").click();
  await expect(page).toHaveURL(/\/de\/$/);
  // A client navigation: no document request at all, so no redirect hop either.
  expect(requests).toEqual([]);
  // The links the BROWSER rendered for the new page (a client-side render, not the server's
  // DOM): the slash on each (fix round N9).
  await expect(page.getByTestId("nav-home")).toHaveAttribute("href", "/de/");
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", "/en/");
  await expect(page.getByTestId("nav-plurals")).toHaveAttribute("href", "/de/plurals/");
});

test("5.9: after the browser cached the 308, the named switch still switches and writes its cookie", async ({
  page,
}) => {
  await page.goto("/de/about");
  await expect(page).toHaveURL(/\/de\/ueber-uns\/$/);
  await hydrated(page);
  expect(await cookieOf(page)).toBe("de");
  await page.getByTestId("switch-en").click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByTestId("page-mark")).toHaveAttribute("data-page", "/about");
  expect(await cookieOf(page)).toBe("en");
  // The cached 308 leads to German again; that page's load records de.
  await page.goto("/de/about");
  await expect(page).toHaveURL(/\/de\/ueber-uns\/$/);
  await hydrated(page);
  expect(await cookieOf(page)).toBe("de");
});

test("5.10: the layer's page, its pathnames key and its factory", async ({ page }) => {
  const r = await follow("/de/layered");
  expect(r.hops).toEqual([
    [308, "/de/layered"],
    [200, "/de/geschichtet/"],
  ]);
  expect(r.page).toBe("/layered");
  await page.goto("/de/geschichtet/");
  await hydrated(page);
  await expect(page.getByTestId("page-mark")).toHaveAttribute("data-page", "/layered");
  // The layer's factory loads the catalogs in the browser too: the nav is translated.
  await expect(page.getByTestId("nav-home")).not.toHaveText("nav.home");
});

test("D1 (5.12): no code of comvi.domains or comvi.alternateLinks in the client or server build", () => {
  expectNoD1Code(process.env.E2E_APP_DIR!);
});
