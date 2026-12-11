/**
 * The URL generator (design note A.2, A.3, D.5) and the alternates (A.4): the prefix
 * policy as a truth table, the fixed stage order, the URL safety invariants.
 */
import { describe, expect, it } from "vitest";
import {
  collectAlternates,
  compilePathnames,
  finishUrl,
  formatUrl,
  impliedLocale,
  prefixUse,
  suffixFor,
  type LocalePrefixMode,
} from "../src/index";

const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;

describe("prefixUse: the truth table of A.2 (F.2 #13)", () => {
  it.each([
    ["always", true, 1],
    ["always", false, 1],
    ["as-needed", true, 0],
    ["as-needed", false, 1],
    ["never", true, 0],
    ["never", false, 0],
  ] as const)("%s, default %s -> %s", (mode, isDefault, use) => {
    expect(prefixUse(mode, isDefault)).toBe(use);
  });
});

describe("finishUrl: stages 4-6", () => {
  it("prefix by operation; a prefixed root is the bare prefix", () => {
    expect(finishUrl(AS_NEEDED, "/about", "de")).toBe("/de/about");
    expect(finishUrl(AS_NEEDED, "/about", "en")).toBe("/about");
    expect(finishUrl(AS_NEEDED, "/", "de")).toBe("/de");
    expect(finishUrl(AS_NEEDED, "/about/", "de")).toBe("/de/about/");
    // A named switch always carries the prefix, the default included, under `never` too (the
    // middleware reads the switch's locale from it, then drops it): one rule in the core, not
    // a copy of the routing with "always" in each adapter.
    expect(finishUrl(AS_NEEDED, "/about", "en", { op: 1 })).toBe("/en/about");
    expect(finishUrl({ ...AS_NEEDED, localePrefix: "never" }, "/about", "en", { op: 1 })).toBe(
      "/en/about",
    );
  });

  it("a hand-built Dest decides the prefix on the destination and prepends its origin once", () => {
    // Codex's case: de is served on a.test (default en) and is the home of b.test.
    const dest = { d: "de", o: "https://b.test" };
    expect(finishUrl(AS_NEEDED, "/about", "de", { op: 2, dest })).toBe("https://b.test/about");
    expect(finishUrl(AS_NEEDED, "/about", "de")).toBe("/de/about");
    expect(finishUrl(AS_NEEDED, "/", "en", { dest })).toBe("https://b.test/en");
    expect(impliedLocale(AS_NEEDED, dest)).toBe("de");
    expect(impliedLocale(AS_NEEDED)).toBe("en");
  });

  it("D.5: no leading // (F.2 #7), no backslash, a captured %2F stays", () => {
    for (const [path, locale] of [
      ["//evil.com", "de"],
      ["//evil.com", "en"],
      ["", "en"],
      ["\\evil.com", "en"],
      ["/\\evil.com", "de"],
    ] as const) {
      const url = finishUrl(AS_NEEDED, path, locale);
      expect(url.startsWith("//"), url).toBe(false);
      expect(url.includes("\\"), url).toBe(false);
      expect(url.startsWith("/"), url).toBe(true);
    }
    expect(finishUrl(AS_NEEDED, "/a%2Fb", "de")).toBe("/de/a%2Fb");
  });

  it("a leading run of / and \\ is one / (lot A review item 2); a later \\ is %5C", () => {
    expect(finishUrl(AS_NEEDED, "/\\evil.com", "en")).toBe("/evil.com");
    expect(finishUrl(AS_NEEDED, "\\\\evil.com", "en")).toBe("/evil.com");
    expect(finishUrl(AS_NEEDED, "//\\evil.com", "de")).toBe("/de/evil.com");
    expect(finishUrl(AS_NEEDED, "/a\\b", "en")).toBe("/a%5Cb");
  });
});

describe("suffixFor: stage 7", () => {
  it("navigate keeps, a switch sets a present locale parameter, SEO drops", () => {
    expect(suffixFor("?lang=de&x=1#h", 0, "lang", "en")).toBe("?lang=de&x=1#h");
    expect(suffixFor("?lang=de&x=1#h", 1, "lang", "en")).toBe("?lang=en&x=1#h");
    expect(suffixFor("?x=1", 1, "lang", "en")).toBe("?x=1");
    expect(suffixFor("?x=1", 1, undefined, "en")).toBe("?x=1");
    expect(suffixFor("?lang=de#h", 2, "lang", "en")).toBe("");
  });
});

describe("formatUrl: stages 0-7", () => {
  const c = compilePathnames(
    { "/blog/[slug]": { de: "/artikel/[slug]" }, "/about": { de: "/über-uns" } },
    false,
  );

  it.each([
    ["/blog/hello", "de", {}, "/de/artikel/hello"],
    ["/blog/hello?x=1#h", "de", {}, "/de/artikel/hello?x=1#h"],
    ["/about/", "de", {}, "/de/%C3%BCber-uns/"],
    ["/über-uns", "en", {}, "/about"],
    ["/elsewhere", "de", {}, "/de/elsewhere"],
    ["/", "de", {}, "/de"],
    ["/about?lang=de", "en", { op: 1, queryParam: "lang" }, "/en/about?lang=en"],
    ["/about?lang=de", "de", { op: 2 }, "/de/%C3%BCber-uns"],
    ["https://x.test/about", "de", {}, "https://x.test/about"],
    ["//x.test/about", "de", {}, "//x.test/about"],
    ["?tab=1", "de", {}, "?tab=1"],
    ["#top", "de", {}, "#top"],
  ] as const)("%s in %s %j -> %s", (href, locale, o, url) => {
    expect(formatUrl(c, AS_NEEDED, href, locale, o)).toBe(url);
  });

  it("without a map: the prefix only", () => {
    expect(formatUrl(undefined, AS_NEEDED, "/blog/hello", "de")).toBe("/de/blog/hello");
  });

  it.each(["always", "as-needed", "never"] as LocalePrefixMode[])(
    "%s: every emitted PATH starts with exactly one slash; a protocol-relative href is external, as written",
    (localePrefix) => {
      for (const href of ["/", "/blog/%2F%2Fevil.com", "/\\evil", "/..//evil.com", "/%2e%2e//evil"])
        expect(formatUrl(c, { defaultLocale: "en", localePrefix }, href, "en")).toMatch(
          /^\/(?!\/)/,
        );
      // `//evil.com` is not a path: an external href (like `https://…`) goes as written
      expect(formatUrl(c, { defaultLocale: "en", localePrefix }, "//evil.com", "en")).toBe(
        "//evil.com",
      );
    },
  );
});

describe("collectAlternates (A.4)", () => {
  const locales = ["en", "de", "fr"];

  it("calls urlOf once per locale (F.2 #18) and builds canonical, languages, x-default", () => {
    const calls: string[] = [];
    const urlOf = (l: string) => (calls.push(l), `/${l}/x`);
    expect(collectAlternates(locales, "en", "de", true, urlOf)).toEqual({
      canonical: "/de/x",
      languages: { en: "/en/x", de: "/de/x", fr: "/fr/x", "x-default": "/en/x" },
    });
    expect(calls).toEqual(locales);
  });

  it("langs false: the canonical only, one call", () => {
    const calls: string[] = [];
    const urlOf = (l: string) => (calls.push(l), `/${l}/x`);
    expect(collectAlternates(locales, "en", "de", false, urlOf)).toEqual({ canonical: "/de/x" });
    expect(calls).toEqual(["de"]);
  });

  it("a page disabled in the locale gives {}; a disabled locale and its x-default are left out", () => {
    const off = (disabled: string[]) => (l: string) => (disabled.includes(l) ? undefined : `/${l}`);
    expect(collectAlternates(locales, "en", "de", true, off(["de"]))).toEqual({});
    expect(collectAlternates(locales, "en", "de", false, off(["de"]))).toEqual({});
    expect(collectAlternates(locales, "en", "de", true, off(["en"]))).toEqual({
      canonical: "/de",
      languages: { de: "/de", fr: "/fr" },
    });
  });
});
