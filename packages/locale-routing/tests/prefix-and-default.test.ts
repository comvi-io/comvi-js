/**
 * `localePrefix: "prefix_and_default"` (routing contract 5.11, design note A.2 `prefixUse` 2):
 * the default locale has both URLs, the unprefixed one public; every other locale is
 * prefixed. `redirectOn` and step 4 of 2.4 act as under `as-needed`; a request that carries the
 * default's prefix keeps it (200, the cookie recorded by the adapter); links, canonical,
 * hreflang and `x-default` are the `as-needed` ones, so moving between the two modes does not
 * shift canonical.
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  checkRoutingOptions,
  compilePathnames,
  finishUrl,
  formatUrl,
  incomingOp,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  normalizeRoutingOptions,
  pageUrl,
  prefixUse,
  selectLocale,
  templateRef,
  type LocaleDetectionSource,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const PAD = { defaultLocale: "en", localePrefix: "prefix_and_default", locales: LOCALES } as const;
const AS_NEEDED = { ...PAD, localePrefix: "as-needed" } as const;

describe("prefixUse: the fourth row", () => {
  it("the default 2 (both, unprefixed public), every other locale 1", () => {
    expect(prefixUse("prefix_and_default", true)).toBe(2);
    expect(prefixUse("prefix_and_default", false)).toBe(1);
  });
});

describe("generated URLs are the as-needed ones", () => {
  const c = compilePathnames(
    { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
    false,
  )!;
  const refs = [{ key: "/about", captures: {} }, templateRef(c, "/blog/[slug]", { slug: "x" })];

  it("navigate and SEO: the default unprefixed; a named switch forces the prefix", () => {
    expect(finishUrl(PAD, "/about", "en")).toBe("/about");
    expect(finishUrl(PAD, "/about", "en", { op: 2 })).toBe("/about");
    expect(finishUrl(PAD, "/about", "en", { op: 1 })).toBe("/en/about");
    expect(finishUrl(PAD, "/about", "de")).toBe("/de/about");
    expect(finishUrl(PAD, "/", "en")).toBe("/");
  });

  it("pageUrl, formatUrl and the alternates equal as-needed's for every page, locale and op", () => {
    for (const ref of refs)
      for (const locale of LOCALES) {
        for (const op of [0, 1, 2] as const)
          expect(pageUrl(c, PAD, ref, locale, { op })).toBe(
            pageUrl(c, AS_NEEDED, ref, locale, { op }),
          );
        expect(alternatesOf(c, PAD, ref, locale, true)).toEqual(
          alternatesOf(c, AS_NEEDED, ref, locale, true),
        );
      }
    expect(formatUrl(c, PAD, "/about?x=1", "en")).toBe("/about?x=1");
    expect(alternatesOf(c, PAD, refs[0]!, "en", true)).toEqual({
      canonical: "/about",
      languages: { en: "/about", de: "/de/ueber-uns", fr: "/fr/about", "x-default": "/about" },
    });
  });
});

describe("incomingOp: the request's own URL keeps the default's prefix (no redirect)", () => {
  it("prefix_and_default: kept only where the prefix names the selected locale", () => {
    expect(incomingOp(PAD, "en", "en")).toBe(1);
    expect(finishUrl(PAD, "/about", "en", { op: incomingOp(PAD, "en", "en") })).toBe("/en/about");
    expect(incomingOp(PAD, undefined, "en")).toBe(0);
    // a detector answered another locale than the prefix: the prefix is not that locale's
    expect(incomingOp(PAD, "de", "en")).toBe(0);
    expect(incomingOp(PAD, "de", "de")).toBe(0);
  });

  it("as-needed, always, never: never kept by this rule (as-needed redirects /en/about)", () => {
    for (const localePrefix of ["as-needed", "always", "never"] as const)
      expect(incomingOp({ ...PAD, localePrefix }, "en", "en")).toBe(0);
  });

  it("a destination's default decides (D1): kept for the destination's unprefixed locale", () => {
    expect(incomingOp(PAD, "de", "de", { d: "de" })).toBe(1);
    expect(incomingOp(PAD, "en", "en", { d: "de" })).toBe(0);
  });
});

describe("selection: redirectOn and step 4 as under as-needed", () => {
  const config = (redirectOn?: "all") =>
    normalizeRoutingOptions({
      locales: LOCALES,
      defaultLocale: "en",
      localePrefix: "prefix_and_default",
      localeDetection: redirectOn ? { redirectOn } : {},
    });
  const cookie = (value: string) => (source: LocaleDetectionSource) =>
    source === "cookie" ? value : undefined;

  it('"root": an unprefixed non-root path is the default (implied); / detects', () => {
    expect(selectLocale(config(), "/about", cookie("de"))).toEqual({
      locale: "en",
      via: "implied",
    });
    expect(selectLocale(config(), "/", cookie("de"))).toEqual({ locale: "de", via: "detected" });
    expect(selectLocale(config(), "/en/about", cookie("de"))).toEqual({
      locale: "en",
      via: "path",
    });
  });

  it('"all": detection on every unprefixed path', () => {
    expect(selectLocale(config("all"), "/about", cookie("de"))).toEqual({
      locale: "de",
      via: "detected",
    });
  });
});

describe("the option", () => {
  it("is the fourth value of localePrefix, normalized as written", () => {
    expect(() =>
      checkRoutingOptions(
        { locales: LOCALES, defaultLocale: "en", localePrefix: "prefix_and_default" },
        MIDDLEWARE_KEYS,
        "@comvi/gate",
      ),
    ).not.toThrow();
    expect(
      normalizeRoutingOptions({
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: "prefix_and_default",
      }).localePrefix,
    ).toBe("prefix_and_default");
  });

  it("an adapter whose lot has not wired it yet throws `later` naming the value", () => {
    for (const [pkg, keys] of [
      ["@comvi/next", MIDDLEWARE_KEYS],
      ["@comvi/nuxt", NUXT_ROUTING_KEYS],
    ] as const)
      expect(() => checkRoutingOptions({ localePrefix: "prefix_and_default" }, keys, pkg)).toThrow(
        expect.objectContaining({
          code: "later",
          message: expect.stringMatching(
            /`localePrefix` \("prefix_and_default"\) is not available yet/,
          ),
        }),
      );
  });

  it("an unknown mode lists the four", () => {
    expect(() =>
      checkRoutingOptions({ localePrefix: "sometimes" }, MIDDLEWARE_KEYS, "@comvi/gate"),
    ).toThrow(/must be one of "always", "as-needed", "never", "prefix_and_default"\.$/);
  });
});
