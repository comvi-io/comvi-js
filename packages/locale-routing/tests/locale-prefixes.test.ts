/**
 * Custom prefixes (routing contract 5.6): `localePrefixes: { "en-GB": "/uk" }`. One seam:
 * reading (`localeOf`, the prefix split) maps the prefix to the CODE, writing (`finishUrl`)
 * maps the code to the prefix; the cookie, the internal `[locale]` segment, hreflang keys and
 * route names keep the code. Under `never` accepted and inert.
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  checkLocalePrefixes,
  compilePathnames,
  extractLocaleFromPath,
  finishUrl,
  hasUrl,
  localeOf,
  normalizeRoutingOptions,
  pageUrl,
  prefixOf,
  selectLocale,
  splitLocalePrefix,
  stripLocalePrefix,
  templateRef,
  validatePathnames,
} from "../src/index";

const LOCALES = ["en", "en-GB", "de"];
const PREFIXES = { "en-GB": "/uk" };
const R = {
  defaultLocale: "en",
  localePrefix: "as-needed",
  locales: LOCALES,
  localePrefixes: PREFIXES,
} as const;

describe("the seam: reading", () => {
  it("the prefix names the code, in any case; the code of a locale with a prefix names nothing", () => {
    expect(localeOf("uk", LOCALES, PREFIXES)).toBe("en-GB");
    expect(localeOf("UK", LOCALES, PREFIXES)).toBe("en-GB");
    expect(localeOf("en-GB", LOCALES, PREFIXES)).toBeUndefined();
    expect(localeOf("de", LOCALES, PREFIXES)).toBe("de");
    expect(localeOf("en-gb", LOCALES)).toBe("en-GB");
  });

  it("split, strip and extract read it; /en-GB/… goes as written", () => {
    expect(splitLocalePrefix("/uk/about", LOCALES, PREFIXES)).toEqual({
      locale: "en-GB",
      rest: "/about",
    });
    expect(splitLocalePrefix("/en-GB/about", LOCALES, PREFIXES)).toEqual({
      rest: "/en-GB/about",
    });
    expect(stripLocalePrefix("/uk", LOCALES, PREFIXES)).toBe("/");
    expect(extractLocaleFromPath("/uk/x", LOCALES, PREFIXES)).toBe("en-GB");
  });

  it("selectLocale reads the prefix as the code", () => {
    const config = normalizeRoutingOptions({
      locales: LOCALES,
      defaultLocale: "en",
      localePrefixes: PREFIXES,
    });
    expect(selectLocale(config, "/uk/about", () => undefined)).toEqual({
      locale: "en-GB",
      via: "path",
    });
    expect(selectLocale(config, "/en-GB/about", () => "de").locale).not.toBe("en-GB");
  });
});

describe("the seam: writing", () => {
  it("finishUrl writes the prefix; a named switch too; the code nowhere", () => {
    expect(prefixOf("en-GB", PREFIXES)).toBe("uk");
    expect(prefixOf("de", PREFIXES)).toBe("de");
    expect(finishUrl(R, "/about", "en-GB")).toBe("/uk/about");
    expect(finishUrl(R, "/", "en-GB")).toBe("/uk");
    expect(finishUrl(R, "/about", "en-GB", { op: 1 })).toBe("/uk/about");
    expect(finishUrl({ ...R, trailingSlash: true }, "/", "en-GB")).toBe("/uk/");
    expect(finishUrl(R, "/about", "de")).toBe("/de/about");
  });

  it("pages and alternates: URLs carry the prefix, hreflang keys the code", () => {
    const c = compilePathnames({ "/about": { "en-GB": "/about-us" } }, false)!;
    const ref = templateRef(c, "/about", {});
    expect(pageUrl(c, R, ref, "en-GB")).toBe("/uk/about-us");
    expect(alternatesOf(c, R, ref, "en-GB", true)).toEqual({
      canonical: "/uk/about-us",
      languages: { en: "/about", "en-GB": "/uk/about-us", de: "/de/about", "x-default": "/about" },
    });
  });

  it("S2: an unprefixed URL whose first segment the reader takes as a prefix has none", () => {
    const c = compilePathnames({ "/[section]/x": {} }, false)!;
    const uk = templateRef(c, "/[section]/x", { section: "uk" });
    const code = templateRef(c, "/[section]/x", { section: "en-GB" });
    expect(pageUrl(c, R, uk, "en")).toBe("");
    expect(hasUrl(c, R, uk, "en")).toBe(false);
    // the code of a locale with a custom prefix is no prefix: that URL exists
    expect(pageUrl(c, R, code, "en")).toBe("/en-GB/x");
  });

  it("under never: accepted and inert", () => {
    const never = normalizeRoutingOptions({
      locales: LOCALES,
      defaultLocale: "en",
      localePrefix: "never",
      localePrefixes: PREFIXES,
    });
    expect(never.localePrefixes).toBeUndefined();
    expect(
      normalizeRoutingOptions({ locales: LOCALES, defaultLocale: "en", localePrefixes: PREFIXES })
        .localePrefixes,
    ).toEqual(PREFIXES);
  });
});

describe("checkLocalePrefixes", () => {
  const check = (p: unknown) => () => checkLocalePrefixes(p, LOCALES, "@comvi/next");
  it("accepts one segment per locale, its own code included", () => {
    expect(check(PREFIXES)).not.toThrow();
    expect(check({ de: "/de", "en-GB": "/gb" })).not.toThrow();
    expect(check(undefined)).not.toThrow();
  });
  it.each([
    [{ "en-GB": "uk" }, "prefix_value"],
    [{ "en-GB": "/" }, "prefix_value"],
    [{ "en-GB": "/u/k" }, "prefix_value"],
    [{ "en-GB": "/u k" }, "prefix_value"],
    [{ "en-GB": "" }, "prefix_value"],
    [{ "en-GB": "/DE" }, "prefix_taken"],
    [{ "en-GB": "/uk", de: "/UK" }, "prefix_taken"],
    [{ fr: "/fr" }, "unknown_locale"],
    [["/uk"], "page_not_object"],
  ])("%j -> %s", (p, code) => {
    expect(check(p)).toThrow(expect.objectContaining({ code }));
  });
});

describe("2.2: a key or value may not start with a prefix either", () => {
  it.each(["/uk/about", "/UK", "/en-GB/x"])("%s", (path) => {
    expect(() =>
      validatePathnames({ [path]: {} }, LOCALES, "@comvi/next", {
        emptyRest: false,
        prefixes: PREFIXES,
      }),
    ).toThrow(expect.objectContaining({ code: "locale_segment" }));
  });
});

describe("review N10, S4c: messages name a prefix as a prefix; prefixPath writes the prefix", () => {
  it("a path starting with a custom prefix names it as the prefix of its locale", () => {
    expect(() =>
      validatePathnames({ "/uk/about": {} }, LOCALES, "@comvi/next", {
        emptyRest: false,
        prefixes: PREFIXES,
      }),
    ).toThrow(/must not start with a locale code \("uk", the custom prefix of "en-GB"\)/);
  });
  it("localePrefixes of the wrong shape: an object of locales", () => {
    expect(() => checkLocalePrefixes(["/uk"], LOCALES, "@comvi/next")).toThrow(
      /`localePrefixes` must be an object of locales\.$/,
    );
  });
  it("prefixPath takes the prefixes (Nuxt's lot A callers write the prefix, never the code)", async () => {
    const { prefixPath } = await import("../src/index");
    expect(prefixPath("/about", "en-GB", "en", "as-needed", PREFIXES)).toBe("/uk/about");
    expect(prefixPath("/about", "en-GB", "en", "as-needed")).toBe("/en-GB/about");
  });
});
