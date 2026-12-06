/**
 * The final review's fix round on the routing core (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  checkRequiredRouting,
  checkUse,
  validateDomains,
  checkRoutingOptions,
  MIDDLEWARE_KEYS,
  DEFINE_ROUTING_KEYS,
  NUXT_ROUTING_KEYS,
  alternatesOf,
  linkHeaderValue,
  pathAlternates,
  compilePathnames,
  domainDestOf,
  finishUrl,
  hasUrl,
  recordsLocale,
  pageUrl,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const compiled = (map: PathnamesMap, locales: string[]) => {
  validatePathnames(map, locales, "@comvi/next", { emptyRest: false });
  return compilePathnames(map, false)!;
};

describe("B1 (R2b S1): a named switch (op 1) keeps the locale-code rule where the public URL has no prefix", () => {
  const c = compiled({ "/[section]/help": {} }, ["en", "de"]);
  const ref = { key: "/[section]/help", captures: { section: "de" } };
  const asNeeded = {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed" as const,
  };

  it("as-needed, default locale: /en/de/help would land on /de/help in German: no URL", () => {
    for (const op of [0, 1, 2] as const) {
      expect(pageUrl(c, asNeeded, ref, "en", { op })).toBe("");
      expect(hasUrl(c, asNeeded, ref, "en", op)).toBe(false);
    }
  });

  it("a locale whose public URL keeps its prefix still has the switch URL", () => {
    expect(pageUrl(c, asNeeded, ref, "de", { op: 1 })).toBe("/de/de/help");
    const always = { ...asNeeded, localePrefix: "always" as const };
    expect(pageUrl(c, always, ref, "en", { op: 1 })).toBe("/en/de/help");
  });
});

describe("B2 (R2b S3): every option's type and value domain is checked, with a code", () => {
  const BASE = { locales: ["en", "de"], defaultLocale: "en" };
  const codeOf = (
    input: object,
    allowed: readonly string[] = MIDDLEWARE_KEYS,
    pkg = "@comvi/next",
  ) => {
    try {
      checkRoutingOptions(input, allowed, pkg);
      return "accepted";
    } catch (error) {
      return (error as { code?: string }).code ?? `untyped: ${String(error)}`;
    }
  };
  const rejected: Array<[string, object, string]> = [
    ["locales a string", { locales: "en", defaultLocale: "en" }, "invalid_type"],
    ["locales empty", { locales: [], defaultLocale: "en" }, "invalid_type"],
    ["a number in locales", { locales: ["en", 5], defaultLocale: "en" }, "invalid_type"],
    ["defaultLocale a number", { locales: ["en"], defaultLocale: 5 }, "invalid_type"],
    ["localeCookie a number", { ...BASE, localeCookie: 5 }, "invalid_type"],
    [
      "a cookie name with attributes",
      { ...BASE, localeCookie: "a=b; Domain=evil.com" },
      "invalid_type",
    ],
    [
      "an object cookie name with attributes",
      { ...BASE, localeCookie: { name: "x; Domain=evil.com" } },
      "invalid_type",
    ],
    [
      "localeCookie.domain with a separator",
      { ...BASE, localeCookie: { domain: "a.com; Secure" } },
      "invalid_type",
    ],
    [
      "localeCookie.sameSite unknown",
      { ...BASE, localeCookie: { sameSite: "bogus" } },
      "invalid_value",
    ],
    ["localeCookie.maxAge a string", { ...BASE, localeCookie: { maxAge: "x" } }, "invalid_type"],
    ["localeCookie.maxAge negative", { ...BASE, localeCookie: { maxAge: -1 } }, "invalid_type"],
    ["localeCookie.secure a string", { ...BASE, localeCookie: { secure: "yes" } }, "invalid_value"],
    ["localeDetection a number", { ...BASE, localeDetection: 7 }, "invalid_type"],
    ["queryParam a number", { ...BASE, localeDetection: { queryParam: 5 } }, "invalid_type"],
    [
      "queryParam not a token",
      { ...BASE, localeDetection: { queryParam: "a b&c" } },
      "invalid_type",
    ],
    [
      "headerName not a token",
      { ...BASE, localeDetection: { headerName: "x locale:" } },
      "invalid_type",
    ],
    ["order not a list", { ...BASE, localeDetection: { order: "cookie" } }, "invalid_type"],
    [
      "resolveAcceptLanguage not a function",
      { ...BASE, localeDetection: { resolveAcceptLanguage: 1 } },
      "invalid_type",
    ],
    ["detectLocale not a function", { ...BASE, detectLocale: "en" }, "invalid_type"],
  ];
  for (const [why, input, code] of rejected)
    it(`rejects ${why}`, () => expect(codeOf(input)).toBe(code));

  it("Next's own object: locales (code strings) and defaultLocale required", () => {
    const required = (input: object) => {
      try {
        checkRequiredRouting(input, "@comvi/next");
        return "accepted";
      } catch (error) {
        return (error as { code?: string }).code;
      }
    };
    expect(required({})).toBe("invalid_type");
    expect(required({ locales: ["en"] })).toBe("invalid_type");
    expect(required({ locales: [{ code: "en" }], defaultLocale: "en" })).toBe("invalid_type");
    expect(required(BASE)).toBe("accepted");
  });

  it('sameSite: "none" without secure is refused: a browser drops such a cookie', () => {
    expect(codeOf({ ...BASE, localeCookie: { sameSite: "none", secure: false } })).toBe(
      "invalid_value",
    );
    expect(codeOf({ ...BASE, localeCookie: { sameSite: "none" } })).toBe("accepted");
    expect(codeOf({ ...BASE, localeCookie: { sameSite: "lax", secure: false } })).toBe("accepted");
  });

  it('the sameSite: "none" message reads as one sentence after "must be one of"', () => {
    expect(() =>
      checkRoutingOptions(
        { ...BASE, localeCookie: { sameSite: "none", secure: false } },
        DEFINE_ROUTING_KEYS,
        "@comvi/next",
      ),
    ).toThrow(
      '[@comvi/next] `localeCookie.secure` must be one of true when `sameSite` is "none" (a browser drops such a cookie without `Secure`).',
    );
  });

  it("accepts the documented shapes", () => {
    expect(codeOf({ ...BASE, localeCookie: false, localeDetection: false })).toBe("accepted");
    expect(codeOf({ ...BASE, localeCookie: "MY_LOCALE" })).toBe("accepted");
    expect(
      codeOf({
        ...BASE,
        localeCookie: {
          name: "lang",
          maxAge: 0,
          secure: true,
          sameSite: "none",
          domain: ".example.com",
        },
        localeDetection: {
          order: ["header", "cookie"],
          redirectOn: "all",
          queryParam: "lang",
          headerName: "x-user-locale",
          resolveAcceptLanguage: () => undefined,
        },
        detectLocale: () => undefined,
        pathnames: {},
        localePrefixes: {},
      }),
    ).toBe("accepted");
  });

  it("Nuxt's module passes locale OBJECTS: accepted there, by their code", () => {
    expect(
      codeOf(
        { locales: [{ code: "en" }, "de"], defaultLocale: "en" },
        NUXT_ROUTING_KEYS,
        "@comvi/nuxt",
      ),
    ).toBe("accepted");
    expect(
      codeOf({ locales: [{ name: "x" }], defaultLocale: "en" }, NUXT_ROUTING_KEYS, "@comvi/nuxt"),
    ).toBe("invalid_type");
  });

  it("locale codes that are prototype names are plain codes, not a crash", () => {
    const locales = ["en", "constructor", "toString"];
    expect(codeOf({ locales, defaultLocale: "en" })).toBe("accepted");
    expect(() =>
      validatePathnames({ "/about": { constructor: "/ueber" } }, locales, "@comvi/next", {
        emptyRest: false,
      }),
    ).not.toThrow();
    const c = compilePathnames({ "/about": {} }, false)!;
    expect(
      pageUrl(
        c,
        { locales, defaultLocale: "en", localePrefix: "always" },
        { key: "/about", captures: {} },
        "toString",
      ),
    ).toBe("/toString/about");
  });
});

describe("B4 (R2b S5): under never with domains, hreflang names only each domain's default", () => {
  it("a translated value gives en-GB its own URL on example.com, which renders en without a cookie: left out", () => {
    const locales = ["en", "en-GB", "de"];
    const domains = [
      { domain: "example.com", defaultLocale: "en", locales: ["en", "en-GB"] },
      { domain: "example.de", defaultLocale: "de", locales: ["de"] },
    ];
    const c = compiled({ "/blog/[slug]": {} }, locales);
    const routing = { locales, defaultLocale: "en", localePrefix: "never" as const };
    const destOf = domainDestOf(domains, "en", "example.com", "https:");
    const out = alternatesOf(
      c,
      routing,
      { key: "/blog/[slug]", captures: { slug: "color" } },
      "en",
      true,
      { "en-GB": { slug: "colour" } },
      destOf,
    );
    expect(out.languages).toEqual({
      en: "https://example.com/blog/color",
      de: "https://example.de/blog/color",
      "x-default": "https://example.com/blog/color",
    });
  });
});

describe("B6 (R2c S3): under never, a URL to ANOTHER domain carries the locale's prefix", () => {
  const routing = {
    locales: ["en", "fr", "de"],
    defaultLocale: "en",
    localePrefix: "never" as const,
  };
  const dest = { d: "en", o: "https://example.com" };
  it("navigation and a switch: prefixed (the destination has no cookie for it)", () => {
    expect(finishUrl(routing, "/blog/hello", "fr", { op: 0, dest })).toBe(
      "https://example.com/fr/blog/hello",
    );
    expect(finishUrl(routing, "/blog/hello", "fr", { op: 1, dest })).toBe(
      "https://example.com/fr/blog/hello",
    );
  });
  it("this domain (relative) and SEO URLs stay unprefixed", () => {
    expect(finishUrl(routing, "/blog/hello", "fr", { op: 0, dest: { d: "en" } })).toBe(
      "/blog/hello",
    );
    expect(finishUrl(routing, "/blog/hello", "fr", { op: 2, dest })).toBe(
      "https://example.com/blog/hello",
    );
  });
});

describe("B12 (R2b S6, R1 O-7): error sentences that are true and lead to no second error", () => {
  const message = (run: () => unknown) => {
    try {
      run();
      return "accepted";
    } catch (error) {
      return `${(error as { code?: string }).code}: ${(error as Error).message}`;
    }
  };
  const BASE = { locales: ["en", "de"], defaultLocale: "en" };
  it("domains that is not a list", () => {
    expect(
      message(() => checkRoutingOptions({ ...BASE, domains: {} }, MIDDLEWARE_KEYS, "@comvi/next")),
    ).toBe(
      "invalid_type: [@comvi/next] `domains` must be a list of `{ domain, defaultLocale, locales }`.",
    );
  });
  it("a domain entry with empty locales", () => {
    expect(
      message(() =>
        validateDomains(
          [{ domain: "a.test", defaultLocale: "en", locales: [] }],
          ["en"],
          "@comvi/next",
        ),
      ),
    ).toBe(
      "invalid_type: [@comvi/next] `domains[0].locales` must be a non-empty list of locale codes.",
    );
  });
  it("a key named like an Object.prototype member is just unknown", () => {
    expect(
      message(() =>
        checkRoutingOptions({ ...BASE, constructor: 1 }, MIDDLEWARE_KEYS, "@comvi/next"),
      ),
    ).toBe("unknown_key: [@comvi/next] `constructor` is not an option.");
  });
  it("alternateLinks at the top names where it goes, as a call", () => {
    const text = message(() =>
      checkRoutingOptions({ ...BASE, alternateLinks: true }, MIDDLEWARE_KEYS, "@comvi/next"),
    );
    expect(text).toMatch(/^unknown_key: .*`alternateLinks` is not an option: /);
    expect(text).toMatch(/createMiddleware/);
    expect(text).toMatch(/alternateLinks\(/);
  });
  it("use that is not a list", () => {
    expect(message(() => checkUse({}, "x", "@comvi/next"))).toBe(
      "invalid_type: [@comvi/next] `use` must be a list of the imported plugins (`domains()`, `alternateLinks()`).",
    );
  });
  it("a domain's own localePrefix: not supported without `modes` (Nuxt; no promise of a later release)", () => {
    expect(
      message(() =>
        validateDomains(
          [{ domain: "a.test", defaultLocale: "en", locales: ["en"], localePrefix: "always" }],
          ["en"],
          "@comvi/next",
        ),
      ),
    ).toBe("later: [@comvi/next] `domains[0].localePrefix` is not supported.");
  });
  it("a shape error reads 'must be', not 'must be one of'", () => {
    expect(
      message(() =>
        checkRoutingOptions({ locales: "en", defaultLocale: "en" }, MIDDLEWARE_KEYS, "@comvi/next"),
      ),
    ).toBe("invalid_type: [@comvi/next] `locales` must be a non-empty list of locale codes.");
  });
});

describe("B13 (R1): a pathnames value is a string or false, never undefined (the type and the check agree)", () => {
  it("validatePathnames throws locale_value for undefined, and the type rejects it", () => {
    // @ts-expect-error `undefined` is not a value of a pathnames entry
    const map: PathnamesMap = { "/about": { de: undefined } };
    expect(() => validatePathnames(map, ["en", "de"], "@comvi/next", { emptyRest: false })).toThrow(
      expect.objectContaining({ code: "locale_value" }),
    );
  });
});

describe('owner 02.12: the fourth mode is "prefix-and-default"; the snake_case spelling is rejected', () => {
  it("the old spelling: invalid_value with the four modes and the new spelling", () => {
    expect(() =>
      checkRoutingOptions(
        { locales: ["en"], defaultLocale: "en", localePrefix: "prefix_and_default" },
        MIDDLEWARE_KEYS,
        "@comvi/next",
      ),
    ).toThrow(
      '[@comvi/next] `localePrefix` must be one of "always", "as-needed", "never", "prefix-and-default" (did you mean "prefix-and-default"?).',
    );
  });
  it("the new spelling is accepted", () => {
    expect(() =>
      checkRoutingOptions(
        { locales: ["en"], defaultLocale: "en", localePrefix: "prefix-and-default" },
        MIDDLEWARE_KEYS,
        "@comvi/next",
      ),
    ).not.toThrow();
  });
});

describe("owner 02.12: a page missing in the visitor's language does not change their language (recordsLocale)", () => {
  const locales = ["en", "de", "uk"];
  const c = compiled(
    { "/about": { de: false, uk: "/pro-nas" }, "/contact": { de: "/kontakt" }, "/blog/[slug]": {} },
    locales,
  );
  const routing = { locales, defaultLocale: "en", localePrefix: "always" as const };
  const about = { key: "/about", captures: {} };
  const contact = { key: "/contact", captures: {} };
  it("cases 1, 4: shown en on /about, cookie de, the page has no German URL: kept", () => {
    expect(recordsLocale(c, routing, about, "en", "de")).toBe(false);
  });
  it("case 6: a page with a German URL: recorded as today", () => {
    expect(recordsLocale(c, routing, contact, "en", "de")).toBe(true);
  });
  it("case 7, and the cookie's own locale or an unknown one: recorded", () => {
    expect(recordsLocale(c, routing, about, "en", undefined)).toBe(true);
    expect(recordsLocale(c, routing, about, "en", "en")).toBe(true);
    expect(recordsLocale(c, routing, about, "en", "xx")).toBe(true);
  });
  it("off the map (no page identity): recorded", () => {
    expect(recordsLocale(c, routing, undefined, "en", "de")).toBe(true);
    expect(recordsLocale(undefined, routing, undefined, "en", "de")).toBe(true);
  });
  it("the orchestrator's precedence: a navigation from ANOTHER locale of the SAME page is a switch", () => {
    expect(recordsLocale(c, routing, about, "uk", "de", { ref: about, locale: "en" })).toBe(true);
    // the same locale, or another page: the keep rule
    expect(recordsLocale(c, routing, about, "uk", "de", { ref: about, locale: "uk" })).toBe(false);
    expect(recordsLocale(c, routing, about, "uk", "de", { ref: contact, locale: "en" })).toBe(
      false,
    );
    // other parameters are another page
    const a = { key: "/blog/[slug]", captures: { slug: "a" } };
    const b = { key: "/blog/[slug]", captures: { slug: "b" } };
    expect(recordsLocale(c, routing, a, "uk", "de", { ref: b, locale: "en" })).toBe(true); // has a de URL
  });
});

describe("C2 (R2b N5): the Link header's encoder and pathAlternates' locale-code rule", () => {
  it("an unencoded astral character is one code point, percent-encoded as UTF-8", () => {
    expect(linkHeaderValue({ languages: { en: "/😀" } }, "https://a.test")).toBe(
      '<https://a.test/%F0%9F%98%80>; rel="alternate"; hreflang="en"',
    );
    // a lone surrogate stays U+FFFD
    expect(linkHeaderValue({ languages: { en: "/\ud800" } }, "https://a.test")).toBe(
      '<https://a.test/%EF%BF%BD>; rel="alternate"; hreflang="en"',
    );
  });
  it("a path whose first segment is a locale code has no unprefixed URL (it would be read as that prefix)", () => {
    const routing = {
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed" as const,
    };
    expect(pathAlternates(routing, "/de/help", "de", true).languages).toEqual({
      de: "/de/de/help",
    });
    expect(pathAlternates(routing, "/help", "de", true).languages).toEqual({
      en: "/help",
      de: "/de/help",
      "x-default": "/help",
    });
  });
});
