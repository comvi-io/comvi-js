/**
 * Lot B-Next item 4: `getAlternates` through the core's `collectAlternates`. Each locale's
 * SEO URL is computed once (`urlOf`, the navigation helper with the SEO operation) and
 * feeds `canonical`, `languages` and `x-default` (the default locale's URL); `canonical`
 * is optional in the type (`tests/types/routing-type.test-d.ts`).
 */
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ formatUrl: 0, pageUrl: 0, coreFormatUrl: 0 }));
vi.mock("@comvi/locale-routing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@comvi/locale-routing")>();
  return {
    ...actual,
    formatUrl: (...args: Parameters<typeof actual.formatUrl>) => {
      calls.formatUrl++;
      return actual.formatUrl(...args);
    },
    pageUrl: (...args: Parameters<typeof actual.pageUrl>) => {
      calls.pageUrl++;
      return actual.pageUrl(...args);
    },
  };
});

// A path off the map goes through the navigation helper, on the client's routing core.
vi.mock("../src/routing/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routing/core")>();
  return {
    ...actual,
    formatUrl: (...args: Parameters<typeof actual.formatUrl>) => {
      calls.coreFormatUrl++;
      return actual.formatUrl(...args);
    },
  };
});

const { defineRouting, getAlternates } = await import("../src/index");

const routing = (localePrefix: "as-needed" | "always" | "never") =>
  defineRouting({
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    localePrefix,
    pathnames: {
      "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
      "/docs/[...path]": { de: "/doku/[...path]" },
      "/news/[id]": { de: "/neu/[id]" },
      "/news/sale": { de: "/rabatt" },
    },
  });

describe("getAlternates with [param] pathnames", () => {
  it("a [slug] page: each locale's slug, x-default the default locale's", () => {
    expect(
      getAlternates(routing("as-needed"), { locale: "de", href: "/blog/hello" }),
    ).toStrictEqual({
      canonical: "/de/artikel/hello",
      languages: {
        en: "/blog/hello",
        de: "/de/artikel/hello",
        fr: "/fr/article/hello",
        "x-default": "/blog/hello",
      },
    });
  });

  it("a [...path] page under always", () => {
    expect(getAlternates(routing("always"), { locale: "fr", href: "/docs/a/b" })).toStrictEqual({
      canonical: "/fr/docs/a/b",
      languages: {
        en: "/en/docs/a/b",
        de: "/de/doku/a/b",
        fr: "/fr/docs/a/b",
        "x-default": "/en/docs/a/b",
      },
    });
  });

  it("the canonical owner: /news/sale is its own page in every locale", () => {
    expect(
      getAlternates(routing("as-needed"), { locale: "de", href: "/news/sale" }).languages,
    ).toEqual({
      en: "/news/sale",
      de: "/de/rabatt",
      fr: "/fr/news/sale",
      "x-default": "/news/sale",
    });
  });

  it("never: the canonical only (one URL serves every locale)", () => {
    expect(getAlternates(routing("never"), { locale: "de", href: "/blog/hello" })).toStrictEqual({
      canonical: "/artikel/hello",
    });
  });

  it("an SEO URL carries no query and no hash (the SEO operation)", () => {
    expect(
      getAlternates(routing("as-needed"), { locale: "de", href: "/blog/x?a=1#b" }),
    ).toStrictEqual({
      canonical: "/de/artikel/x",
      languages: {
        en: "/blog/x",
        de: "/de/artikel/x",
        fr: "/fr/article/x",
        "x-default": "/blog/x",
      },
    });
  });

  it.each(["as-needed", "always", "never"] as const)(
    "%s: a page of the map: each locale's SEO URL from the core's pageUrl exactly once",
    (mode) => {
      const r = routing(mode);
      calls.formatUrl = 0;
      calls.pageUrl = 0;
      getAlternates(r, { locale: "de", href: "/blog/hello" });
      expect([calls.pageUrl, calls.formatUrl]).toStrictEqual([
        mode === "never" ? 1 : r.locales.length,
        0,
      ]);
    },
  );

  it.each(["as-needed", "always", "never"] as const)(
    "%s: a path off the map is each locale's helper URL once",
    (mode) => {
      const r = routing(mode);
      calls.coreFormatUrl = 0;
      getAlternates(r, { locale: "de", href: "/elsewhere" });
      expect(calls.coreFormatUrl).toBe(mode === "never" ? 1 : r.locales.length);
    },
  );
});
