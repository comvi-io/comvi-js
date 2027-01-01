import http from "node:http";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * Lot D1 on the DOMAINS variant build of `test-apps/next` (Next 15) and `test-apps/next16`
 * (Next 16), `.next-d1`, served by `run.mjs` on one fixed port under two hosts (Chromium and
 * Node resolve `*.localhost` to loopback): `a.localhost` (en default; uk with the custom prefix
 * `/ua`, ar, es) and `b.localhost` (de default; fr), `use: [domains()]` in the routing,
 * `alternateLinks()` in the middleware; requests with `x-e2e-trust: 1` go to a middleware with
 * `trustForwardedHost: true`.
 *
 * Absolute URLs are `https:` in production (routing contract 5.4); the app serves plain HTTP, so
 * the browser's `https://*.localhost` requests are fetched over HTTP by the test and fulfilled
 * as they came (status, headers, cookies, body). HTTP checks send raw requests with any `Host`.
 *
 * Every browser test fails on a `console.error`, an uncaught error or a hydration warning.
 */
const BASE = new URL(process.env.E2E_BASE_URL!);
const PORT = Number(BASE.port);
const A = `a.localhost:${PORT}`;
const B = `b.localhost:${PORT}`;
const HOSTS = new Set([A, B]);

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

/** One request to the app with any `Host` (and any other header), no redirect followed. */
function raw(path: string, headers: Record<string, string>): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: PORT,
        path,
        method: "GET",
        setHost: false,
        headers: { "accept-language": "en", "sec-fetch-dest": "document", ...headers },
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

/** The `Location`, parsed (Next writes one on the request's own host relative). */
const locationOf = (r: Raw, host: string) =>
  r.headers.location ? new URL(r.headers.location, `http://${host}`) : null;
const setCookies = (r: Raw) => ([] as string[]).concat(r.headers["set-cookie"] ?? []);
/** The URLs of a `Link` header, parsed, by hreflang. */
function links(r: Raw): Record<string, URL> {
  const out: Record<string, URL> = {};
  const value = String(r.headers.link ?? "");
  for (const m of value.matchAll(/<([^>]+)>; rel="alternate"; hreflang="([^"]+)"/g))
    out[m[2]!] = new URL(m[1]!);
  return out;
}

/**
 * Follow redirects as a browser would, each on its own host with that host's cookies, until a
 * page: the redirects it took (5.4's bound) and the last response.
 */
async function follow(host: string, path: string, headers: Record<string, string> = {}) {
  const jar: Record<string, string> = {};
  const hops: string[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await raw(path, {
      ...headers,
      host,
      ...(jar[host] ? { cookie: `comvi_locale=${jar[host]}` } : {}),
    });
    const cookie = setCookies(r)
      .map((c) => /^comvi_locale=([^;]*)/.exec(c)?.[1])
      .find(Boolean);
    if (cookie) jar[host] = cookie;
    const loc = locationOf(r, host);
    if (!loc) return { hops, last: r, host, jar };
    hops.push(loc.href);
    if (loc.host !== host) expect(HOSTS.has(loc.host), loc.href).toBe(true);
    host = loc.host;
    path = loc.pathname + loc.search;
  }
  throw new Error(`more than 5 redirects: ${hops.join(" → ")}`);
}

/**
 * The browser's `https://*.localhost` requests, fetched over HTTP and fulfilled as they came
 * (status, headers, cookies, body), a redirect's `Location` made an `http:` URL: Chromium does
 * not route the request a fulfilled redirect leads to, so the next hop goes to the app directly.
 */
async function overHttp(context: BrowserContext) {
  await context.route(/^https:\/\/[ab]\.localhost:\d+\//, async (route) => {
    const url = route
      .request()
      .url()
      .replace(/^https:/, "http:");
    const response = await route.fetch({ url, maxRedirects: 0 });
    const headers = response.headers();
    if (headers.location)
      headers.location = new URL(headers.location, url).href.replace(/^https:/, "http:");
    await route.fulfill({ response, headers });
  });
}
/** A URL on `host` at `path`, either scheme (the test serves `https:` URLs over `http:`). */
const on = (host: string, path: string) =>
  new RegExp(`^https?://${host.replace(/\./g, "\\.")}${path}$`);

// A routed request still in flight when a test ends belongs to no test: drop the routes first. The
// page goes before them: a prefetch it starts without the routes is an `https:` request to the HTTP
// server, a console error (`ERR_SSL_PROTOCOL_ERROR`) that is not the app's.
test.afterEach(async ({ context, page }) => {
  await page.goto("about:blank");
  await context.unrouteAll({ behavior: "ignoreErrors" });
});

const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);

test("5.4: /fr/… on a foreign domain is ONE 307 to fr's home, prefixed, without a cookie or Link", async () => {
  const r = await raw("/fr/p/about", { host: A, cookie: "comvi_locale=en" });
  expect(r.status).toBe(307);
  const loc = locationOf(r, A)!;
  expect(loc.protocol).toBe("https:");
  expect(loc.host).toBe(B);
  expect(loc.pathname).toBe("/fr/p/about");
  expect(setCookies(r)).toEqual([]);
  expect(r.headers.link).toBeUndefined();
});

test("5.4: reaching the page takes at most two redirects; the first carries the domain AND the localized path", async () => {
  // fr is not b's default: one redirect
  const fr = await follow(A, "/fr/p/about");
  expect(fr.hops).toHaveLength(1);
  expect(fr.last.status).toBe(200);
  // de is b's default: the cross-domain 307 already has the German path; b drops the prefix
  // and records de
  const de = await follow(A, "/de/p/about");
  expect(new URL(de.hops[0]!).pathname).toBe("/de/p/ueber-uns");
  expect(de.hops.length).toBeLessThanOrEqual(2);
  expect(de.last.status).toBe(200);
  expect(de.host).toBe(B);
  expect(de.jar[B]).toBe("de");
  // en from b: a's default
  const en = await follow(B, "/en/p/about");
  expect(en.hops.length).toBeLessThanOrEqual(2);
  expect(en.host).toBe(A);
  expect(en.last.headers["x-comvi-locale"]).toBe("en");
});

test("5.4: on / detection chooses among the domain's locales", async () => {
  // b serves de and fr: an English browser gets b's default
  const b = await raw("/", { host: B, "accept-language": "en" });
  expect(b.status).toBe(200);
  expect(b.headers["x-comvi-locale"]).toBe("de");
  const fr = await raw("/", { host: B, "accept-language": "fr" });
  expect(fr.status).toBe(307);
  expect(locationOf(fr, B)!.host).toBe(B);
  expect(locationOf(fr, B)!.pathname).toBe("/fr");
  // a does not serve de: the next language it serves, uk, with its custom prefix
  const a = await raw("/", { host: A, "accept-language": "de,uk;q=0.5" });
  expect(a.status).toBe(307);
  expect(locationOf(a, A)!.pathname).toBe("/ua");
});

test("5.4 + 5.9: canonical, hreflang and the Link header are on each locale's home, absolute", async () => {
  const r = await raw("/p/about", { host: A });
  expect(r.status).toBe(200);
  const l = links(r);
  expect(Object.keys(l).sort()).toEqual(["ar", "de", "en", "es", "fr", "uk", "x-default"]);
  expect(l.en!.href).toBe(`https://${A}/p/about`);
  expect(l.de!.href).toBe(`https://${B}/p/ueber-uns`);
  expect(l.fr!.href).toBe(`https://${B}/fr/p/about`);
  expect(l.uk!.href).toBe(`https://${A}/ua/p/about`);
  expect(l["x-default"]!.href).toBe(`https://${A}/p/about`);
  // the page's metadata (`getAlternates`): the same URLs in the HTML
  expect(r.body).toContain(`<link rel="canonical" href="https://${A}/p/about"`);
  expect(r.body).toMatch(new RegExp(`hrefLang="de" href="https://${B}/p/ueber-uns"`, "i"));
  expect(r.body).toMatch(new RegExp(`hrefLang="uk" href="https://${A}/ua/p/about"`, "i"));
  // b's German page: canonical on b
  const de = await raw("/p/ueber-uns", { host: B });
  expect(de.body).toContain(`<link rel="canonical" href="https://${B}/p/ueber-uns"`);
});

test("5.4: a <Link> to a locale on another domain is absolute in the server HTML and after hydration; clicking it lands there and the destination writes the cookie", async ({
  page,
  context,
}) => {
  await overHttp(context);
  const html = (await raw("/p/about", { host: A })).body;
  const want = `https://${B}/de/p/ueber-uns`;
  expect(html).toMatch(
    new RegExp(
      `href="${want}"[^>]*data-testid="switch-de"|data-testid="switch-de"[^>]*href="${want}"`,
    ),
  );
  await page.goto(`http://${A}/p/about`);
  await hydrated(page);
  await expect(page.getByTestId("switch-de")).toHaveAttribute("href", want);
  // a locale a serves: relative, with the custom prefix
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/ua/p/about");
  await page.getByTestId("switch-de").click();
  await page.waitForURL(on(B, "/p/ueber-uns"));
  await expect(page.getByTestId("nav-locale")).toHaveText("de");
  // the source wrote nothing; b's middleware recorded de on b
  const cookies = await context.cookies([`http://${B}`, `http://${A}`]);
  expect(cookies.filter((c) => c.name === "comvi_locale").map((c) => [c.domain, c.value])).toEqual([
    ["b.localhost", "de"],
  ]);
  await hydrated(page);
  // and back: the switch to en goes to a, prefixed; a drops the prefix and records en
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", `https://${A}/en/p/about`);
  await page.getByTestId("switch-en").click();
  await page.waitForURL(on(A, "/p/about"));
  await expect(page.getByTestId("nav-locale")).toHaveText("en");
});

test("5.6: a custom prefix in the URL; the [locale] param, the cookie, hreflang and the locale header keep the code", async ({
  page,
}) => {
  const r = await raw("/ua/p/about", { host: A });
  expect(r.status).toBe(200);
  expect(r.headers["x-comvi-locale"]).toBe("uk");
  expect(setCookies(r).join()).toMatch(/comvi_locale=uk/);
  // `<html lang={locale}>` from the `[locale]` param
  expect(r.body).toMatch(/<html lang="uk"/);
  expect(links(r).uk!.pathname).toBe("/ua/p/about");
  // a link on the uk page writes the prefix
  expect(r.body).toContain('href="/ua/p/blog/hello"');
  // `/uk/…` (the code of a locale with a custom prefix) goes as written: no redirect, en
  const code = await raw("/uk/p/about", { host: A });
  expect(code.status).not.toBe(307);
  expect(code.headers["x-comvi-locale"]).toBe("en");
  // usePathname strips the prefix
  await page.goto(`http://${A}/ua/p/about`);
  await hydrated(page);
  await expect(page.getByTestId("client-pathname")).toHaveText("/p/about");
});

test("5.6 (review R2c B1): a PRERENDERED page of the custom-prefix locale: the static HTML has the public paths, and it hydrates cleanly", async ({
  page,
}) => {
  // `/p/x/old` is static in uk (generateStaticParams): Next's server `usePathname()` is the
  // internal `/uk/p/x/old` there, the browser's `/ua/p/x/old`.
  const r = await raw("/ua/p/x/old", { host: A });
  expect(r.status).toBe(200);
  expect(r.body).not.toMatch(/href="[^"]*\/uk\/p\/x\/old"/);
  expect(r.body).toMatch(/data-testid="client-pathname"[^>]*>\/p\/x\/old</);
  for (const [locale, want] of [
    ["uk", "/ua/p/x/old"],
    ["en", "/en/p/x/old"],
    ["de", `https://${B}/de/p/x/old`],
  ] as const)
    expect(r.body).toMatch(
      new RegExp(
        `href="${want}"[^>]*data-testid="switch-${locale}"|data-testid="switch-${locale}"[^>]*href="${want}"`,
      ),
    );
  // the browser: no hydration error (the fixture fails on any console error)
  await page.goto(`http://${A}/ua/p/x/old`);
  await hydrated(page);
  await expect(page.getByTestId("client-pathname")).toHaveText("/p/x/old");
  await expect(page.getByTestId("switch-en")).toHaveAttribute("href", "/en/p/x/old");
});

test("5.4: an unknown host is served as without domains", async () => {
  const r = await raw("/fr/p/about", { host: `c.localhost:${PORT}`, cookie: "comvi_locale=fr" });
  expect(r.status).toBe(200);
  expect(r.headers["x-comvi-locale"]).toBe("fr");
  // SEO URLs stay on the configured homes
  for (const url of Object.values(links(r))) expect(HOSTS.has(url.host), url.href).toBe(true);
});

test("5.4: X-Forwarded-Host is ignored without trustForwardedHost and honoured with it", async () => {
  const plain = await raw("/p/about", { host: A, "x-forwarded-host": B });
  expect(plain.headers["x-comvi-locale"]).toBe("en");
  const trusted = await raw("/p/about", { host: A, "x-forwarded-host": B, "x-e2e-trust": "1" });
  expect(trusted.headers["x-comvi-locale"]).toBe("de");
});

test("5.4: hostile hosts never produce a Location or Link URL outside the configured hosts", async () => {
  let cross = 0;
  for (const host of ["evil.test", `a.localhost@evil.test:${PORT}`, `evil.test/${A}`, A])
    for (const xfh of [undefined, `evil.test, ${A}`, `${B}`])
      for (const trust of [false, true])
        for (const path of ["/", "/fr/p/about", "/de/p/about", "/p/about"]) {
          const r = await raw(path, {
            host,
            ...(xfh ? { "x-forwarded-host": xfh } : {}),
            ...(trust ? { "x-e2e-trust": "1" } : {}),
          });
          const loc = locationOf(r, host);
          // a Location on the request's own host is that request's origin; any other host
          // must be a configured one
          // (the host the request's own URL has, as a URL parser reads the `Host` text)
          if (loc && loc.host !== new URL(`http://${host}`).host) {
            cross++;
            expect(HOSTS.has(loc.host), `${host} ${xfh} ${path}: ${loc.href}`).toBe(true);
          }
          for (const url of Object.values(links(r)))
            expect(HOSTS.has(url.host), `${host} ${xfh} ${path}: ${url.href}`).toBe(true);
        }
  expect(cross).toBeGreaterThan(0);
});

test("5.1 × 5.4: createRedirect from a Server Action to another domain's locale lands there", async ({
  page,
  context,
}) => {
  await overHttp(context);
  await page.goto(`http://${A}/r/away`);
  await hydrated(page);
  await page.getByTestId("redirect-away").click();
  await page.waitForURL(on(B, "/fr/p/about"));
  await expect(page.getByTestId("nav-locale")).toHaveText("fr");
});

test("5.2 × 5.4: <LocaleParams> translated slugs: the switch to another domain's locale is absolute with its slug", async ({
  page,
}) => {
  await page.goto(`http://${A}/p/post/hello`);
  await hydrated(page);
  await expect(page.getByTestId("sls-de")).toHaveAttribute(
    "href",
    `https://${B}/de/p/beitrag/hallo`,
  );
  await expect(page.getByTestId("sls-fr")).toHaveAttribute(
    "href",
    `https://${B}/fr/p/post/bonjour`,
  );
});
