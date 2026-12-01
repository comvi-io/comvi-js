import { test as base, expect, request as http, type Page } from "@playwright/test";

/** Shared by the variant specs (`nuxt-never`, `nuxt-all`, `nuxt-nomap`): a console-clean page. */
export const BASE = process.env.E2E_BASE_URL!;
if (!BASE) throw new Error("E2E_BASE_URL is not set — run this through `pnpm test-apps:smoke`.");

export const test = base.extend<{ errors: string[] }>({
  context: async ({ browser }, use) => {
    const context = await browser.newContext({ timezoneId: "UTC", locale: "en-US" });
    await use(context);
    await context.close();
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (/^Failed to load resource: the server responded with a status of 404/.test(m.text()))
          return;
        if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "console errors and warnings, uncaught errors").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);
export const cookieOf = async (page: Page) =>
  (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
export const markOf = (html: string) =>
  [...html.matchAll(/data-page="([^"]*)" data-testid="page-mark"[^>]*>([^<]*)</g)].pop()?.[1] ??
  null;

/** A direct entry from a fresh client (no cookie jar), every redirect followed by hand. */
export async function enter(url: string, headers: Record<string, string> = {}) {
  const request = await http.newContext({ baseURL: BASE });
  const statuses: number[] = [];
  const cookies: string[] = [];
  let cookie = headers.cookie;
  for (;;) {
    const r = await request.get(url, {
      headers: { "accept-language": "en", ...headers, ...(cookie ? { cookie } : {}) },
      maxRedirects: 0,
    });
    statuses.push(r.status());
    for (const h of r.headersArray())
      if (h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale=")) {
        cookies.push(h.value.split(";")[0]!);
        cookie = h.value.split(";")[0]!;
      }
    if (r.status() !== 307 || statuses.length > 4) {
      const html = await r.text();
      await request.dispose();
      return { statuses, final: url, cookies, page: markOf(html), html };
    }
    url = new URL(r.headers()["location"]!, new URL(url, BASE)).pathname;
  }
}

/** The app's router in the page: `push(url)` and wait until the address bar has it. */
export const push = (page: Page, url: string) =>
  page.evaluate(async (to) => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    await app.config.globalProperties.$router.push(to).catch(() => {});
  }, url);
