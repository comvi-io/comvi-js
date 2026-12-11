/**
 * Routing contract 2.3 (encoding) and 2.4 (the table that reduces a localized
 * path to its page), through the middleware and the navigation helpers.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getCanonicalPathname, urlOf } from "./helpers/table";

const hit = (middleware: ReturnType<typeof createMiddleware>, path: string) => {
  const response = middleware(new NextRequest(`https://example.com${path}`));
  return {
    location: response.headers.get("location"),
    rewrite: response.headers.get("x-middleware-rewrite"),
    locale: response.headers.get("x-comvi-locale"),
  };
};

describe("2.4: the order of the table, and the 0.7 bug of 1.6", () => {
  // `/info` is the `de` slug of `/about` AND the `fr` slug of `/info-page`.
  const config = {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    localePrefix: "always",
    pathnames: { "/about": { de: "/info" }, "/info-page": { fr: "/info" } },
  } as const;
  const middleware = createMiddleware(config);
  const routing = defineRouting(config);

  it("row 1: /fr/info is the fr page /info-page, not the page whose de slug it is", () => {
    expect(hit(middleware, "/fr/info")).toEqual({
      location: null,
      rewrite: "https://example.com/fr/info-page",
      locale: "fr",
    });
    expect(getCanonicalPathname("/info", routing, "fr")).toBe("/info-page");
  });

  it("row 1 for the other locale: /de/info is /about", () => {
    expect(hit(middleware, "/de/info").rewrite).toBe("https://example.com/de/about");
  });

  it("row 2: a page's key in a locale with another value redirects to that value", () => {
    expect(hit(middleware, "/de/about").location).toBe("https://example.com/de/info");
    expect(hit(middleware, "/fr/info-page").location).toBe("https://example.com/fr/info");
  });

  it("row 2a: a key in a locale without a value shows the page", () => {
    expect(hit(middleware, "/en/about")).toEqual({
      location: null,
      rewrite: null,
      locale: "en",
    });
  });

  it("row 3: another locale's value of exactly one page redirects to this locale's path", () => {
    const two = createMiddleware({
      ...config,
      pathnames: { "/about": { de: "/ueber-uns", fr: "/a-propos" } },
    });
    expect(hit(two, "/fr/ueber-uns").location).toBe("https://example.com/fr/a-propos");
    expect(hit(two, "/en/ueber-uns").location).toBe("https://example.com/en/about");
  });

  it("row 3 with two candidate pages falls to row 4: the path goes as it is", () => {
    // `/info` is a value of two pages, in two other locales than `en`.
    expect(hit(middleware, "/en/info")).toEqual({
      location: null,
      rewrite: null,
      locale: "en",
    });
  });

  it("row 4: a path off the map goes as it is", () => {
    expect(hit(middleware, "/de/contact")).toEqual({ location: null, rewrite: null, locale: "de" });
  });
});

describe("2.3: readable config, one encoded comparison form, encoded output", () => {
  const config = {
    locales: ["en", "de", "uk"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    pathnames: { "/about": { de: "/über-uns", uk: "/про-нас" } },
  } as const;
  const middleware = createMiddleware(config);
  const routing = defineRouting(config);
  const getPathname = createGetPathname(routing);

  it("a request for the encoded slug shows the page", () => {
    expect(hit(middleware, "/de/%C3%BCber-uns")).toEqual({
      location: null,
      rewrite: "https://example.com/de/about",
      locale: "de",
    });
    expect(hit(middleware, "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81").rewrite).toBe(
      "https://example.com/uk/about",
    );
  });

  it("lower-case percent escapes are the same path", () => {
    expect(hit(middleware, "/de/%c3%bcber-uns").rewrite).toBe("https://example.com/de/about");
  });

  it("the canonical path redirects to the encoded slug", () => {
    expect(hit(middleware, "/uk/about").location).toBe(
      "https://example.com/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81",
    );
    expect(hit(middleware, "/de/about").location).toBe("https://example.com/de/%C3%BCber-uns");
  });

  it("getPathname, urlOf and getCanonicalPathname agree on the encoded form", () => {
    expect(getPathname({ locale: "de", href: "/about" })).toBe("/de/%C3%BCber-uns");
    expect(getPathname({ locale: "uk", href: "/about" })).toBe(
      "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81",
    );
    expect(urlOf(routing, "/about", "uk")).toBe("/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81");
    // Readable or encoded, a slug resolves to its page.
    expect(getCanonicalPathname("/über-uns", routing, "de")).toBe("/about");
    expect(getCanonicalPathname("/%C3%BCber-uns", routing, "de")).toBe("/about");
  });

  it("a path off the map with a reserved character is not redirected to itself", () => {
    // `&` stays raw in a request path and `encodeURIComponent` escapes it: compared
    // in two different forms, `/de/a&b` redirected to itself forever.
    expect(hit(middleware, "/de/a&b")).toEqual({ location: null, rewrite: null, locale: "de" });
    expect(hit(middleware, "/de/a%26b")).toEqual({ location: null, rewrite: null, locale: "de" });
  });

  it("a malformed escape matches nothing and goes as it is", () => {
    expect(hit(middleware, "/de/%E0%A4%A")).toEqual({
      location: null,
      rewrite: null,
      locale: "de",
    });
  });
});

describe("a generated internal target stays same-origin (review item 2)", () => {
  const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });

  // 0.8: a path written with a locale's prefix that is not clean (a backslash) is no localized
  // URL: it is cleaned (a backslash is text, `%5C`) and prefixed as any other path.
  it.each([
    ["/en/\\evil.com", "en", "/en/%5Cevil.com"],
    ["/en/\\\\evil.com", "en", "/en/%5C%5Cevil.com"],
    ["/en//\\evil.com", "en", "/en//%5Cevil.com"],
    ["/de/\\evil.com", "de", "/de/de/%5Cevil.com"],
  ])("urlOf(routing, %j, %j) -> %j", (href, locale, expected) => {
    const url = urlOf(routing, href, locale);

    expect(url).toBe(expected);
    expect(new URL(url, "https://example.com").origin).toBe("https://example.com");
  });

  it("a path a browser reads as another host (`/\\evil.com`) has no URL (the href rule)", () => {
    expect(urlOf(routing, "/\\evil.com", "de")).toBe("");
  });

  it("an encoded slash is segment data: it is neither decoded nor collapsed", () => {
    expect(urlOf(routing, "/a%2Fb", "de")).toBe("/de/a%2Fb");
  });
});
