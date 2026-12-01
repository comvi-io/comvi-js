import http from "node:http";
import { test as base, expect, type Page } from "@playwright/test";

/**
 * Lot D1 fix round, the domains variant where a locale has two domains (`.next-d1m`: de on
 * a.localhost and b.localhost), so the server `<I18nProvider>` reads the request's domain from the
 * middleware's header. A client may send that header itself on a request the middleware does not
 * see (the documented matcher skips a path with a dot) or one it answers with its own 404: every
 * href the page renders is relative or on a configured domain, whatever the value.
 */
const BASE = new URL(process.env.E2E_BASE_URL!);
const PORT = Number(BASE.port);
const A = `a.localhost:${PORT}`;
const B = `b.localhost:${PORT}`;
const ORIGINS = new Set([`https://${A}`, `https://${B}`]);

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "console errors, uncaught errors or hydration warnings").toEqual([]);
    },
    { auto: true },
  ],
});

function raw(
  path: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: PORT,
        path,
        setHost: false,
        headers: { "accept-language": "en", "sec-fetch-dest": "document", ...headers },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode!, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);

const HOSTILE = [
  "https:/\\evil.com/x//a.localhost:" + PORT,
  "javascript:alert(1)//a.localhost:" + PORT,
  "data:text/html,x//a.localhost:" + PORT,
  "http://a.localhost:" + PORT,
  "https://evil.com",
  "evil.com",
  B,
  A,
];

test("a client's domain header on a path the matcher skips or the routing's 404: only configured or relative hrefs", async () => {
  let rendered = 0;
  for (const path of ["/en/catch/x.txt", "/de/catch/y.json", "/de/outside"])
    for (const value of HOSTILE) {
      const r = await raw(path, { host: A, "x-comvi-domain": value });
      const hrefs = [...r.body.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);
      rendered += hrefs.length;
      for (const href of hrefs) {
        if (!/^[a-z][a-z\d+.-]*:|^\/\//i.test(href)) continue;
        expect(ORIGINS.has(new URL(href).origin), `${path} ${value}: ${href}`).toBe(true);
      }
    }
  expect(rendered).toBeGreaterThan(0);
});

test("the provider reads the request's domain: de is relative on a, the default's unprefixed URL on b", async ({
  page,
}) => {
  await page.goto(`http://${A}/p/about`);
  await hydrated(page);
  await expect(page.getByTestId("switch-de")).toHaveAttribute("href", "/de/p/ueber-uns");
  const b = await raw("/p/ueber-uns", { host: B });
  expect(b.body).toMatch(
    /href="https:\/\/a\.localhost:\d+\/en\/p\/about"[^>]*data-testid="switch-en"|data-testid="switch-en"[^>]*href="https:\/\/a\.localhost:\d+\/en\/p\/about"/,
  );
});
