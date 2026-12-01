/**
 * The final review's fix round on the routing core (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  checkRequiredRouting,
  checkRoutingOptions,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  alternatesOf,
  compilePathnames,
  domainDestOf,
  finishUrl,
  hasUrl,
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
    ["locales a string", { locales: "en", defaultLocale: "en" }, "invalid_value"],
    ["locales empty", { locales: [], defaultLocale: "en" }, "invalid_value"],
    ["a number in locales", { locales: ["en", 5], defaultLocale: "en" }, "invalid_value"],
    ["defaultLocale a number", { locales: ["en"], defaultLocale: 5 }, "invalid_value"],
    ["localeCookie a number", { ...BASE, localeCookie: 5 }, "invalid_value"],
    [
      "a cookie name with attributes",
      { ...BASE, localeCookie: "a=b; Domain=evil.com" },
      "invalid_value",
    ],
    [
      "an object cookie name with attributes",
      { ...BASE, localeCookie: { name: "x; Domain=evil.com" } },
      "invalid_value",
    ],
    [
      "localeCookie.domain with a separator",
      { ...BASE, localeCookie: { domain: "a.com; Secure" } },
      "invalid_value",
    ],
    [
      "localeCookie.sameSite unknown",
      { ...BASE, localeCookie: { sameSite: "bogus" } },
      "invalid_value",
    ],
    ["localeCookie.maxAge a string", { ...BASE, localeCookie: { maxAge: "x" } }, "invalid_value"],
    ["localeCookie.maxAge negative", { ...BASE, localeCookie: { maxAge: -1 } }, "invalid_value"],
    ["localeCookie.secure a string", { ...BASE, localeCookie: { secure: "yes" } }, "invalid_value"],
    ["localeDetection a number", { ...BASE, localeDetection: 7 }, "invalid_value"],
    ["queryParam a number", { ...BASE, localeDetection: { queryParam: 5 } }, "invalid_value"],
    [
      "queryParam not a token",
      { ...BASE, localeDetection: { queryParam: "a b&c" } },
      "invalid_value",
    ],
    [
      "headerName not a token",
      { ...BASE, localeDetection: { headerName: "x locale:" } },
      "invalid_value",
    ],
    ["order not a list", { ...BASE, localeDetection: { order: "cookie" } }, "invalid_value"],
    [
      "resolveAcceptLanguage not a function",
      { ...BASE, localeDetection: { resolveAcceptLanguage: 1 } },
      "invalid_value",
    ],
    ["detectLocale not a function", { ...BASE, detectLocale: "en" }, "invalid_value"],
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
    expect(required({})).toBe("invalid_value");
    expect(required({ locales: ["en"] })).toBe("invalid_value");
    expect(required({ locales: [{ code: "en" }], defaultLocale: "en" })).toBe("invalid_value");
    expect(required(BASE)).toBe("accepted");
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
          secure: false,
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
    ).toBe("invalid_value");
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
