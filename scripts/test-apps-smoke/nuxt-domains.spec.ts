import { request as http } from "@playwright/test";
import { BASE, D1_TEXT, builtText, cookieOf, expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Lot D1 (routing contract 5.4, 5.9) on a production build of `test-apps/nuxt4` (or the Nuxt 3
 * app) with `COMVI_E2E_DOMAINS=<port>`: `a.localhost` (en, es, uk, ar), `b.localhost` (de,
 * de-AT), `c.localhost` (fr) at the stand's port; `alternateLinks: true`. Chromium resolves
 * `*.localhost` to the loopback. The stand answers HTTPS (its own certificate, ignored), the scheme
 * the module's absolute URLs carry in production, so a click on one lands there.
 */
const PORT = new URL(BASE).port;
const home = (x: string, path = "") => `https://${x}.localhost:${PORT}${path}`;
const at = (x: string, path = "/") => home(x, path);
const HOMES = ["a", "b", "c"].map((x) => home(x));

/** A direct entry from a fresh client on `host`, every redirect followed by hand (across hosts). */
async function enter(url: string, headers: Record<string, string> = {}) {
  const request = await http.newContext({ ignoreHTTPSErrors: true });
  const responses: Array<{ url: string; status: number; cookie?: string }> = [];
  for (;;) {
    const r = await request.get(url, {
      headers: { "accept-language": "en", "sec-fetch-dest": "document", ...headers },
      maxRedirects: 0,
    });
    const cookie = r
      .headersArray()
      .find((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale="))
      ?.value.split(";")[0];
    responses.push({ url, status: r.status(), ...(cookie ? { cookie } : {}) });
    if (r.status() < 300 || r.status() >= 400 || responses.length > 4) {
      const html = await r.text();
      await request.dispose();
      return { responses, html };
    }
    url = new URL(r.headers()["location"]!, url).href;
  }
}

test("D1: /fr/… on a foreign domain reaches the page in at most two redirects; the destination writes the cookie", async () => {
  const { responses } = await enter(at("b", "/fr/about"));
  expect(responses).toEqual([
    { url: at("b", "/fr/about"), status: 307 },
    { url: home("c", "/fr/a-propos"), status: 307, cookie: "comvi_locale=fr" },
    { url: home("c", "/a-propos"), status: 200 },
  ]);
  // the bound: at most two redirects before the page (5.4, the core's domainRedirectUrl)
  expect(responses.filter((r) => r.status === 307).length).toBeLessThanOrEqual(2);
  for (const r of responses) expect(HOMES).toContain(new URL(r.url).origin);
});

test("D2: <NuxtLinkLocale> to a locale on another domain is an absolute href in SSR and after hydration; console clean", async ({
  page,
}) => {
  const ssr = (await enter(at("a", "/about"))).html;
  const href = (id: string) =>
    new RegExp(
      `data-testid="${id}"[^>]*href="([^"]*)"|href="([^"]*)"[^>]*data-testid="${id}"`,
    ).exec(ssr);
  const m = href("link-fr");
  expect(m?.[1] ?? m?.[2]).toBe(home("c", "/fr/a-propos"));
  const sw = href("switch-de");
  expect(sw?.[1] ?? sw?.[2]).toBe(home("b", "/de/ueber-uns"));
  await page.goto(at("a", "/about"));
  await hydrated(page);
  await expect(page.getByTestId("link-fr")).toHaveAttribute("href", home("c", "/fr/a-propos"));
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/uk/about");
});

test("D3: clicking it lands on the other domain, with the cookie its server wrote; none for that locale here", async ({
  page,
  context,
}) => {
  await page.goto(at("a", "/about"));
  await hydrated(page);
  await page.getByTestId("link-fr").click();
  await expect(page).toHaveURL(home("c", "/a-propos"));
  await expect(page.locator("html")).toHaveAttribute("lang", "fr-FR");
  const cookies = await context.cookies();
  expect(
    cookies
      .filter((c) => c.name === "comvi_locale")
      .map((c) => [c.domain, c.value])
      .sort(),
  ).toEqual([["c.localhost", "fr"]]);
});

test("D4: the cross-domain named switch (switchLocalePath) lands with the destination's cookie", async ({
  page,
  context,
}) => {
  await page.goto(at("b", "/"));
  await hydrated(page);
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", home("a", "/en"));
  await page.getByTestId("switch-en").click();
  await expect(page).toHaveURL(home("a", "/"));
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  const value = async (url: string) =>
    (await context.cookies(url)).find((c) => c.name === "comvi_locale")?.value;
  expect(await value(home("a"))).toBe("en");
  // b's own choice stays b's: no cookie crosses domains
  expect(await value(at("b"))).toBe("de");
});

test("D5: a client navigation on the same domain stays client-side; the host's state matches the server's", async ({
  page,
}) => {
  await page.goto(at("b", "/"));
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  await page.getByTestId("switch-de-AT").click();
  await expect(page).toHaveURL(at("b", "/de-AT"));
  await expect(page.locator("html")).toHaveAttribute("lang", "de-AT");
  expect(await cookieOf(page)).toBe("de-AT");
});

test("D6 (5.12): the control - the domains code is in this build's client and server, the Link writer only on the server", () => {
  const dir = process.env.E2E_APP_DIR!;
  const client = builtText(dir, "client");
  const server = builtText(dir, "server");
  expect(client).toContain(D1_TEXT.hosts);
  expect(client).not.toContain(D1_TEXT.links);
  expect(server).toContain(D1_TEXT.hosts);
  expect(server).toContain(D1_TEXT.links);
});
