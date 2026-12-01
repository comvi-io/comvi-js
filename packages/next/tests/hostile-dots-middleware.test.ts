// @vitest-environment node
/**
 * The middleware with the shared hostile table (D.5): every `Location` and every rewrite
 * target, parsed against the request's origin, stays on it (or on a configured domain),
 * starts with one `/`, and a rewrite stays under `/<locale>/…`. `NextRequest` parses the URL
 * as Next does (a WHATWG parser resolves `..` and `%2e%2e` before the middleware runs), so
 * the middleware never sees a dot segment; this pins that its answers stay safe if that
 * changes. Plus the locale header a CLIENT sends (`x-comvi-locale`): never forwarded as
 * written to a Server Component on a response the middleware continues.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { BASE, HOSTILE_HREFS, HOSTILE_REQUESTS, unsafe } from "@comvi/test-utils/hostileHrefs";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { domains } from "../src/routing/domains";

const MAP = {
  "/about": { de: "/ueber-uns" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/admin": false,
  "/only-en": { de: false },
} as const;
const MODES = ["always", "as-needed", "never", "prefix_and_default"] as const;
const PATHS = [
  ...HOSTILE_REQUESTS,
  ...HOSTILE_HREFS.filter((h) => !/[\t\n\r\\]/.test(h)).map((h) => h.replace(/#.*$/, "")),
];

describe.each(
  MODES.flatMap((localePrefix) =>
    [undefined, true, false].flatMap((trailingSlash) =>
      [false, true].map((withDomains) => ({ localePrefix, trailingSlash, withDomains })),
    ),
  ),
)("middleware on hostile paths: $localePrefix ts=$trailingSlash domains=$withDomains", (o) => {
  const mw = createMiddleware({
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: o.localePrefix,
    pathnames:
      o.localePrefix === "never" || o.withDomains
        ? { "/about": { de: "/ueber-uns" }, "/admin": false }
        : MAP,
    ...(o.trailingSlash === undefined ? {} : { trailingSlash: o.trailingSlash }),
    ...(o.withDomains
      ? {
          domains: [
            { domain: "app.test", defaultLocale: "en", locales: ["en"] },
            { domain: "b.test", defaultLocale: "de", locales: ["de"] },
          ],
          use: [domains()],
        }
      : {}),
  } as never);
  const origins = o.withDomains ? [BASE, "https://b.test"] : [BASE];

  it("every Location and rewrite target is safe", () => {
    const failures: string[] = [];
    for (const path of PATHS)
      for (const cookie of ["en", "de"]) {
        const response = mw(
          new NextRequest(BASE + path, { headers: { cookie: `comvi_locale=${cookie}` } }),
        );
        const location = response.headers.get("location");
        const bad = location && unsafe(location, undefined, origins);
        if (bad) failures.push(`${path} [${cookie}] Location: ${bad}`);
        const rewrite = response.headers.get("x-middleware-rewrite");
        if (rewrite) {
          const locale = response.headers.get("x-comvi-locale")!;
          const under = new URL(rewrite).pathname === "/_not-found" ? undefined : "/" + locale;
          const r = unsafe(rewrite, under, origins);
          if (r) failures.push(`${path} [${cookie}] rewrite: ${r}`);
        }
      }
    expect(failures).toEqual([]);
  });
});

describe("a client's x-comvi-locale never reaches a Server Component as written", () => {
  const mw = createMiddleware({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: { "/admin": false, "/about": { de: "/ueber-uns" } },
  } as never);
  it.each([
    ["the /_next skip", "/_next/static/x.js"],
    ["the /api skip", "/api/x"],
    ["a page outside i18n (bypassed)", "/admin"],
    ["the routing's own 404", "/de/admin"],
    ["a page", "/de/ueber-uns"],
  ])("%s", (_why, path) => {
    const response = mw(new NextRequest(BASE + path, { headers: { "x-comvi-locale": "<evil>" } }));
    expect(response.headers.has("x-middleware-override-headers"), "overridden").toBe(true);
    const forwarded = response.headers.get("x-middleware-request-x-comvi-locale");
    expect(forwarded === null || forwarded === "en" || forwarded === "de", String(forwarded)).toBe(
      true,
    );
  });
});

/**
 * The routing's own 404 (5.3) is a rewrite to Next's `/_not-found`, a static page Next serves
 * with `s-maxage=31536000`. Where the 404 was not decided by the URL alone (no prefix: the
 * reselection read the cookie and Accept-Language, or the app's detector), the same URL is a
 * redirect for another visitor, so the 404 must not be stored by a shared cache.
 * (Under `never` every `false` form is rejected by the configuration check, so this case does
 * not exist there.)
 */
describe("a routing 404 that depends on the visitor is not cacheable", () => {
  for (const localePrefix of ["always", "as-needed", "prefix_and_default"] as const) {
    const mw = createMiddleware({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix,
      pathnames: { "/x": { en: false } },
      localeDetection: { redirectOn: "all" },
    } as never);
    const run = (path: string, cookie?: string) =>
      mw(
        new NextRequest(BASE + path, {
          headers: cookie ? { cookie: `comvi_locale=${cookie}` } : {},
        }),
      );
    it(`${localePrefix}: /x is a 404 for one visitor and a redirect for another`, () => {
      const en = run("/x", "en");
      expect(en.headers.get("x-middleware-rewrite")).toContain("/_not-found");
      expect(run("/x", "de").headers.get("location")).toBeTruthy();
      expect(en.headers.get("cache-control")).toBe("private, no-store");
    });
    it(`${localePrefix}: /en/x is a 404 by its URL alone: no header of ours`, () => {
      const r = run("/en/x", "de");
      expect(r.headers.get("x-middleware-rewrite")).toContain("/_not-found");
      expect(r.headers.get("cache-control")).toBeNull();
    });
  }
});
