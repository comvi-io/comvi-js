// @vitest-environment node
/**
 * Lot B-Next item 7: the URL safety invariants of design note D.5, on the adapter. Every
 * URL the middleware and the navigation helpers emit for a hostile input is parsed against
 * a known base and checked as data (origin, pathname), never compared as text.
 *
 * 1. A same-origin redirect or rewrite stays on the request's origin.
 * 2. Cross-host authorities come from `domains` only (D1): no `domains` here, so every
 *    emitted URL is relative or on the request's origin.
 * 3. Every emitted pathname starts with exactly one `/`, after substitution too.
 * 4. No emitted URL contains a backslash.
 * 5. A captured `%2F` stays `%2F`.
 * 6. An external href the app wrote is returned unchanged and never localized.
 */
import type { UrlObject } from "url";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { localizeHref, localizeUrlObject } from "../src/routing/utils";

const BASE = "https://app.test";
const PATHNAMES = {
  "/about": { de: "/ueber-uns" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/shop/[[...path]]": { de: "/laden/[[...path]]" },
};

/** Request paths an attacker controls: slashes, backslashes, encoded ones, control bytes. */
const HOSTILE = [
  "//evil.com",
  "/de//evil.com",
  "/de/\\evil.com",
  "/de/%5Cevil.com",
  "/de/%2F%2Fevil.com",
  "/de/artikel/%2F%2Fevil.com",
  "/de/artikel/%5C%5Cevil.com",
  "/de/doku/%2F/%2F/evil.com",
  "/de/doku/..%2F..%2Fevil.com",
  "/de/laden/%09/evil.com",
  "/de/blog//evil.com",
  "/blog/%2F%2Fevil.com",
  "/artikel/%5Cevil.com",
  "/en/%2Fevil.com",
];

/** D.5 (1, 3, 4) for one emitted URL: parsed against the base. */
function checkEmitted(emitted: string, origin = BASE) {
  expect(emitted, "a backslash in an emitted URL").not.toContain("\\");
  const url = new URL(emitted, BASE);
  expect(url.origin, `${emitted} leaves the origin`).toBe(origin);
  expect(url.pathname, `${emitted}: the pathname starts with one slash`).toMatch(/^\/(?!\/)|^\/$/);
}

describe.each(["as-needed", "always", "never"] as const)("D.5 in %s", (localePrefix) => {
  const config = { locales: ["en", "de"], defaultLocale: "en", localePrefix, pathnames: PATHNAMES };
  const middleware = createMiddleware(config);

  it.each(HOSTILE)("middleware on %j: same origin, one leading slash, no backslash", (path) => {
    // `new NextRequest` parses the URL as Next does; the middleware sees `nextUrl.pathname`.
    const response = middleware(
      new NextRequest(BASE + path, { headers: { cookie: "comvi_locale=de" } }),
    );
    for (const header of ["location", "x-middleware-rewrite"]) {
      const value = response.headers.get(header);
      if (value) checkEmitted(value);
    }
  });

  const routing = defineRouting(config);
  const getPathname = createGetPathname(routing);
  const hrefs = HOSTILE.flatMap((p) => [p, p.replace(/^\/(en|de)/, "")]).filter(
    (p) => !p.startsWith("//"),
  );

  it.each(hrefs)("navigation helpers on %j: one leading slash, no backslash", (href) => {
    for (const locale of ["en", "de"]) {
      checkEmitted(localizeHref(href, locale, routing));
      // (a string only for another domain's absolute URL: this routing has no domains)
      checkEmitted((localizeUrlObject({ pathname: href }, locale, routing) as UrlObject).pathname!);
      checkEmitted(getPathname({ locale, href }));
      const { canonical, languages } = getAlternates(routing, { locale, href });
      for (const url of [canonical!, ...Object.values(languages ?? {})]) checkEmitted(url);
    }
  });
});

describe("D.5 (5): a captured %2F stays %2F", () => {
  const middleware = createMiddleware({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: PATHNAMES,
  });
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: PATHNAMES,
  });

  it("on a redirect, a rewrite and a link", () => {
    const redirect = middleware(new NextRequest(`${BASE}/de/blog/a%2Fb`));
    expect(new URL(redirect.headers.get("location")!).pathname).toBe("/de/artikel/a%2Fb");
    const rewrite = middleware(new NextRequest(`${BASE}/de/artikel/a%2Fb`));
    expect(new URL(rewrite.headers.get("x-middleware-rewrite")!).pathname).toBe("/de/blog/a%2Fb");
    expect(localizeHref("/blog/a%2Fb", "de", routing)).toBe("/de/artikel/a%2Fb");
    expect(localizeHref("/docs/a%2Fb/c", "de", routing)).toBe("/de/doku/a%2Fb/c");
  });
});

describe("D.5 (6): an external href is returned unchanged", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: PATHNAMES,
  });
  const getPathname = createGetPathname(routing);

  it.each(["https://evil.com/blog/x", "//evil.com/blog/x", "javascript:alert(1)", "mailto:a@b.c"])(
    "%s",
    (href) => {
      expect(localizeHref(href, "de", routing)).toBe(href);
      expect(getPathname({ locale: "de", href })).toBe(href);
      expect(
        localizeUrlObject(
          { protocol: "https:", host: "evil.com", pathname: "/blog/x" },
          "de",
          routing,
        ),
      ).toEqual({
        protocol: "https:",
        host: "evil.com",
        pathname: "/blog/x",
      });
    },
  );
});
