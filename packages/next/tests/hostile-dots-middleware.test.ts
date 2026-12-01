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
          use: [domains],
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
