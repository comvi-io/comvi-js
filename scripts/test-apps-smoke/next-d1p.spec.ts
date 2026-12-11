import http from "node:http";
import { test as base, expect, type Page } from "@playwright/test";

/**
 * The `prefix-and-default` variant build (`.next-d1p`) of `test-apps/next` and `next16`:
 * `localePrefix: "prefix-and-default"` and `alternateLinks({ origin: "https://example.com" })`
 * without domains. The default locale answers with and without its prefix; every link,
 * canonical, hreflang and `x-default` is the unprefixed one; the `Link` header is on the
 * configured origin, never on the request's `Host`.
 */
const BASE = new URL(process.env.E2E_BASE_URL!);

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

interface Raw {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}
function raw(path: string, headers: Record<string, string> = {}): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: Number(BASE.port),
        path,
        setHost: false,
        headers: {
          host: BASE.host,
          "accept-language": "en",
          "sec-fetch-dest": "document",
          ...headers,
        },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
function links(r: Raw): Record<string, URL> {
  const out: Record<string, URL> = {};
  for (const m of String(r.headers.link ?? "").matchAll(
    /<([^>]+)>; rel="alternate"; hreflang="([^"]+)"/g,
  ))
    out[m[2]!] = new URL(m[1]!);
  return out;
}
const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);

test("5.11: /en/p/about is 200 where it stands and records en; /p/about is 200 without a cookie", async () => {
  const prefixed = await raw("/en/p/about", { cookie: "comvi_locale=de" });
  expect(prefixed.status).toBe(200);
  expect(prefixed.headers["x-comvi-locale"]).toBe("en");
  expect(String(prefixed.headers["set-cookie"] ?? "")).toMatch(/comvi_locale=en/);
  const plain = await raw("/p/about");
  expect(plain.status).toBe(200);
  expect(plain.headers["set-cookie"]).toBeUndefined();
});

test("5.11 + 5.9: canonical, hreflang, x-default and the Link header are unprefixed for the default, on the configured origin", async () => {
  const r = await raw("/en/p/about", { host: "evil.test" });
  expect(r.body).toContain('<link rel="canonical" href="https://example.com/p/about"');
  const l = links(r);
  expect(l.en!.href).toBe("https://example.com/p/about");
  expect(l["x-default"]!.href).toBe("https://example.com/p/about");
  expect(l.de!.href).toBe("https://example.com/de/p/ueber-uns");
  // never the request's Host
  for (const url of Object.values(l)) expect(url.origin).toBe("https://example.com");
  // none on a redirect
  const redirect = await raw("/", { cookie: "comvi_locale=de" });
  expect(redirect.status).toBe(307);
  expect(redirect.headers.link).toBeUndefined();
});

test("5.11: the named switch to the default keeps its prefix and is answered without a redirect", async ({
  page,
}) => {
  const responses: number[] = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/en/p/")) responses.push(r.status());
  });
  await page.goto(`${BASE.origin}/de/p/ueber-uns`);
  await hydrated(page);
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", "/en/p/about");
  await page.getByTestId("switch-en").click();
  await page.waitForURL(`${BASE.origin}/en/p/about`);
  await expect(page.getByTestId("nav-locale")).toHaveText("en");
  expect(responses.filter((s) => s >= 300 && s < 400)).toEqual([]);
  // a plain link in en is unprefixed
  await expect(page.getByTestId("go-slug")).toHaveAttribute("href", "/p/blog/hello");
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "comvi_locale")?.value).toBe("en");
});
