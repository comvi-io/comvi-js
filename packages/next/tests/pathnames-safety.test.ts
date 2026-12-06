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
 * 6. An external href the app wrote is returned unchanged and never localized; a `javascript:`
 *    one has no URL (`""`, the inert link).
 *
 * The navigation helpers take a key or a path without a locale prefix (the 0.8 link contract):
 * a path written WITH a locale's prefix is a localized URL, handed to Next as written (Next and
 * the browser resolve it on the page's origin), so (3) and (4) hold for every other href.
 */
import type { UrlObject } from "url";
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { cleanPath } from "@comvi/locale-routing";
import { linkHref, urlOf } from "./helpers/table";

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
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // A localized URL (the first segment a locale's prefix, a clean path) goes as written, on
    // this origin.
    const asWritten = /^\/(en|de)(\/|$)/.test(href) && cleanPath(href) === href;
    // One a browser reads as another host (`/\\evil.com`) leaves the site: no URL (the href rule)
    if (new URL(href, BASE).origin !== BASE) {
      for (const locale of ["en", "de"]) {
        expect(urlOf(routing, href, locale)).toBe("");
        expect(linkHref(routing, { pathname: href }, locale)).toBe("");
        expect(getPathname({ locale, href })).toBe("");
      }
      return;
    }
    const emitted = (url: string) => {
      if (asWritten) {
        expect(url).toBe(href);
        expect(new URL(url, BASE).origin).toBe(BASE);
      } else checkEmitted(url);
    };
    for (const locale of ["en", "de"]) {
      emitted(urlOf(routing, href, locale));
      // (a string only for another domain's absolute URL: this routing has no domains)
      emitted((linkHref(routing, { pathname: href }, locale) as UrlObject).pathname!);
      emitted(getPathname({ locale, href }));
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
    expect(urlOf(routing, "/blog/a%2Fb", "de")).toBe("/de/artikel/a%2Fb");
    expect(urlOf(routing, "/docs/a%2Fb/c", "de")).toBe("/de/doku/a%2Fb/c");
  });
});

describe("D.5 (6): an external href is returned unchanged", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: PATHNAMES,
  });
  const getPathname = createGetPathname(routing);

  // (`//evil.com/blog/x` has no URL: no explicit origin, the href rule)
  it.each(["https://evil.com/blog/x", "mailto:a@b.c"])("%s", (href) => {
    expect(urlOf(routing, href, "de")).toBe(href);
    expect(getPathname({ locale: "de", href })).toBe(href);
    expect(
      urlOf(routing, { protocol: "https:", host: "evil.com", pathname: "/blog/x" }, "de"),
    ).toBe("https://evil.com/blog/x");
  });

  it('a javascript: href has no URL: the link and the helpers give ""', () => {
    expect(urlOf(routing, "javascript:alert(1)", "de")).toBe("");
    expect(getPathname({ locale: "de", href: "javascript:alert(1)" })).toBe("");
  });
});
