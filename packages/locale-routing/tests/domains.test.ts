/**
 * Domains (routing contract 5.4 with the critic's revision 10; design note A.2 `Dest`, E4):
 * the data's validation, the effective host, the home of a locale, the destination chosen
 * BEFORE the prefix, the host's scope for selection, `U` with the domain defaults, and the
 * `domains` plugin. Pure: the host is passed in.
 */
import { describe, expect, it } from "vitest";
import {
  checkUse,
  domainDestOf,
  domainOf,
  domains,
  domainsUnprefixed,
  finishUrl,
  homeOf,
  incomingOp,
  normalizeRoutingOptions,
  requestHost,
  routingPlugins,
  selectLocale,
  validateDomains,
  validatePathnames,
  type DomainConfig,
  type LocaleDetectionSource,
} from "../src/index";
import { domainScope } from "./helpers/test-only";

const LOCALES = ["en", "de", "fr"];
/** Codex's case (5.4): a.test (default en, also de), b.test (home of de), c.test (fr). */
const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr", "en"] },
];
const R = { defaultLocale: "en", localePrefix: "as-needed", locales: LOCALES } as const;

describe("validateDomains", () => {
  const check =
    (d: unknown, locales = LOCALES) =>
    () =>
      validateDomains(d, locales, "@comvi/next");
  it("accepts the shape of 5.4; undefined and [] are no domains", () => {
    expect(check(DOMAINS)).not.toThrow();
    expect(check(undefined)).not.toThrow();
    expect(check([])).not.toThrow();
    expect(check([{ domain: "[::1]:3000", defaultLocale: "en", locales: LOCALES }])).not.toThrow();
  });
  it.each([
    ["not an array", { domain: "a.test" }, "invalid_type"],
    ["an entry that is no object", ["a.test"], "domain_entry"],
    ["no locales", [{ domain: "a.test", defaultLocale: "en" }], "invalid_type"],
    ["empty locales", [{ domain: "a.test", defaultLocale: "en", locales: [] }], "invalid_type"],
    [
      "a scheme",
      [{ domain: "https://a.test", defaultLocale: "en", locales: LOCALES }],
      "domain_host",
    ],
    ["a path", [{ domain: "a.test/x", defaultLocale: "en", locales: LOCALES }], "domain_host"],
    ["no host", [{ defaultLocale: "en", locales: LOCALES }], "domain_host"],
    [
      "a host twice, in another case",
      [
        { domain: "a.test", defaultLocale: "en", locales: LOCALES },
        { domain: "A.TEST", defaultLocale: "de", locales: ["de"] },
      ],
      "domain_duplicate",
    ],
    [
      "an unknown locale",
      [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de", "fr", "it"] }],
      "unknown_locale",
    ],
    [
      "a default outside its locales",
      [{ domain: "a.test", defaultLocale: "it", locales: LOCALES }],
      "default_locale",
    ],
    [
      "a locale in no domain",
      [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
      "domain_missing",
    ],
    [
      "localePrefix per domain without `modes` (Nuxt)",
      [{ domain: "a.test", defaultLocale: "en", locales: LOCALES, localePrefix: "always" }],
      "later",
    ],
    [
      "an unknown key",
      [{ domain: "a.test", defaultLocale: "en", locales: LOCALES, home: true }],
      "unknown_key",
    ],
  ])("%s", (_why, d, code) => {
    expect(check(d)).toThrow(expect.objectContaining({ code }));
  });
});

describe("the host", () => {
  it("Host; X-Forwarded-Host only with trustForwardedHost (its first value); lower case", () => {
    expect(requestHost("A.test", "evil.test", undefined)).toBe("a.test");
    expect(requestHost("A.test", "evil.test", false)).toBe("a.test");
    expect(requestHost("a.test", "B.test, proxy", true)).toBe("b.test");
    expect(requestHost("a.test", null, true)).toBe("a.test");
    expect(requestHost(null, null, true)).toBeUndefined();
  });
  it("comparison: exact, port included, without case; an unknown host is no domain", () => {
    expect(domainOf(DOMAINS, "A.TEST")?.domain).toBe("a.test");
    expect(domainOf(DOMAINS, "c.test")).toBeUndefined();
    expect(domainOf(DOMAINS, "c.test:8080")?.defaultLocale).toBe("fr");
    expect(domainOf(DOMAINS, "a.test:3000")).toBeUndefined();
    expect(domainOf(DOMAINS, undefined)).toBeUndefined();
  });
  it("the home: where the locale is default, else the first that lists it", () => {
    expect(homeOf(DOMAINS, "de")?.domain).toBe("b.test");
    expect(homeOf([DOMAINS[0]!, DOMAINS[2]!], "de")?.domain).toBe("a.test");
    expect(homeOf(DOMAINS, "en")?.domain).toBe("a.test");
  });
});

describe("the destination first, then the prefix by ITS default (E4)", () => {
  const on = (host?: string) => domainDestOf(DOMAINS, "en", host, "https:");
  it("navigate: stays on this host when it serves the locale (relative), else the home (absolute)", () => {
    expect(finishUrl(R, "/about", "de", { dest: on("a.test")("de", 0) })).toBe("/de/about");
    expect(finishUrl(R, "/about", "de", { dest: on("b.test")("de", 0) })).toBe("/about");
    expect(finishUrl(R, "/about", "fr", { dest: on("a.test")("fr", 0) })).toBe(
      "https://c.test:8080/about",
    );
    expect(finishUrl(R, "/about", "en", { dest: on("b.test")("en", 0) })).toBe(
      "https://a.test/about",
    );
  });
  it("SEO: always the locale's home, absolute", () => {
    expect(finishUrl(R, "/about", "de", { op: 2, dest: on("a.test")("de", 2) })).toBe(
      "https://b.test/about",
    );
    expect(finishUrl(R, "/about", "en", { op: 2, dest: on(undefined)("en", 2) })).toBe(
      "https://a.test/about",
    );
  });
  it("a named switch keeps the prefix, across domains too", () => {
    expect(finishUrl(R, "/about", "fr", { op: 1, dest: on("a.test")("fr", 1) })).toBe(
      "https://c.test:8080/fr/about",
    );
    expect(finishUrl(R, "/about", "en", { op: 1, dest: on("a.test")("en", 1) })).toBe("/en/about");
  });
  it("an unknown host: as without domains (relative, the top default unprefixed)", () => {
    expect(on("x.test")("de", 0)).toEqual({ d: "en" });
    expect(finishUrl(R, "/about", "de", { dest: on("x.test")("de", 0) })).toBe("/de/about");
  });
  it("the protocol is the adapter's (development: the request's); a base path follows the host", () => {
    expect(domainDestOf(DOMAINS, "en", "a.test", "http", "/base")("de", 2)).toEqual({
      d: "de",
      o: "http://b.test/base",
    });
  });
  it("prefix-and-default: the destination's default keeps a request's prefix", () => {
    const pad = { ...R, localePrefix: "prefix-and-default" } as const;
    expect(incomingOp(pad, "de", "de", on("b.test")("de", 0))).toBe(1);
    expect(incomingOp(pad, "de", "de", on("a.test")("de", 0))).toBe(0);
  });
  it("D.5 invariant 2: an absolute URL's authority is a configured domain, whatever the host says", () => {
    for (const host of ["evil.test", "a.test@evil.test", "a.test", undefined])
      for (const l of LOCALES)
        for (const op of [0, 1, 2] as const) {
          const url = finishUrl(R, "//evil.test/x", l, { op, dest: on(host)(l, op) });
          if (/^https?:/.test(url))
            expect(DOMAINS.map((d) => d.domain)).toContain(new URL(url).host);
          else expect(url.startsWith("//")).toBe(false);
        }
  });
});

describe("selection on a domain (scope)", () => {
  const config = normalizeRoutingOptions({ locales: LOCALES, defaultLocale: "en" });
  const read =
    (answers: Partial<Record<LocaleDetectionSource, string>>) =>
    (source: LocaleDetectionSource, candidates: readonly string[] = LOCALES) =>
      source === "accept-language"
        ? (answers[source] ?? "").split(",").find((l) => candidates.includes(l))
        : answers[source];
  const scope = domainScope(DOMAINS, "b.test");
  it("on / detection chooses among the domain's locales; step 4 gives the domain's default", () => {
    expect(scope).toEqual({ defaultLocale: "de", locales: ["de"] });
    expect(selectLocale(config, "/", read({ cookie: "fr" }), undefined, { scope })).toEqual({
      locale: "de",
      via: "default",
    });
    expect(selectLocale(config, "/x", read({}), undefined, { scope })).toEqual({
      locale: "de",
      via: "implied",
    });
  });
  it("a multi-candidate source is matched against the domain's locales", () => {
    const a = domainScope(DOMAINS, "a.test");
    expect(
      selectLocale(config, "/", read({ "accept-language": "fr,de" }), undefined, { scope: a }),
    ).toEqual({
      locale: "de",
      via: "detected",
    });
  });
  it("a source naming a locale the host does not serve is skipped, not the end of the search", () => {
    // a reader that ignores the candidates (a custom one): the cookie names another domain's locale
    const blind = (source: LocaleDetectionSource) =>
      source === "cookie" ? "en" : source === "accept-language" ? "de" : undefined;
    expect(selectLocale(config, "/", blind, undefined, { scope })).toEqual({
      locale: "de",
      via: "detected",
    });
    // under never, the slug of the host's locale after a foreign cookie
    expect(
      selectLocale(config, "/", (s) => (s === "cookie" ? "fr" : undefined), "de", { scope }),
    ).toEqual({
      locale: "de",
      via: "detected",
    });
  });
  it("a prefix of a foreign locale is still the path's locale (the adapter redirects to its home)", () => {
    expect(selectLocale(config, "/fr/x", read({}), undefined, { scope })).toEqual({
      locale: "fr",
      via: "path",
    });
    expect(domainDestOf(DOMAINS, "en", "b.test", "https:")("fr", 0).o).toBe("https://c.test:8080");
  });
  it("an unknown host has no scope", () => {
    expect(domainScope(DOMAINS, "x.test")).toBeUndefined();
  });
});

describe("U: the domain defaults share one unprefixed table (2.2)", () => {
  it("as-needed and prefix-and-default: the top default and each domain default", () => {
    expect(domainsUnprefixed("as-needed", LOCALES, "en", DOMAINS)).toEqual(["en", "de", "fr"]);
    expect(
      domainsUnprefixed("prefix-and-default", LOCALES, "en", DOMAINS.slice(0, 1)),
    ).toBeUndefined();
    expect(domainsUnprefixed("always", LOCALES, "en", DOMAINS)).toBeUndefined();
    expect(domainsUnprefixed("never", LOCALES, "en", DOMAINS)).toEqual(LOCALES);
  });
  it("the unprefixed rules of 2.2 apply to it", () => {
    const u = domainsUnprefixed("as-needed", LOCALES, "en", DOMAINS);
    const map = { "/blog/[s]": { de: "/artikel/[s]" }, "/artikel/neu": {} };
    expect(() =>
      validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false }),
    ).not.toThrow();
    expect(() =>
      validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false, unprefixed: u }),
    ).toThrow(expect.objectContaining({ code: "unprefixed_shadow" }));
    expect(() =>
      validatePathnames({ "/about": { de: false } }, LOCALES, "@comvi/next", {
        emptyRest: false,
        unprefixed: u,
      }),
    ).toThrow(expect.objectContaining({ code: "unprefixed_false" }));
  });
});

describe("the plugin and `use`", () => {
  const routing = { ...R, domains: DOMAINS };
  const request = (headers: Record<string, string>, protocol = "https:") => ({
    header: (n: string) => headers[n],
    protocol,
  });
  it("domains data without the domains function in use is an error", () => {
    expect(() => checkUse(routing, undefined, "@comvi/next")).toThrow(
      expect.objectContaining({ code: "use_missing" }),
    );
    expect(() => checkUse(routing, [domains], "@comvi/next")).not.toThrow();
    expect(() => checkUse({ domains: [] }, undefined, "@comvi/next")).not.toThrow();
    expect(() => checkUse(routing, [{}], "@comvi/next")).toThrow(
      expect.objectContaining({ code: "invalid_value" }),
    );
  });
  it("point 1: the scope and the destinations of the request's host; U with the defaults", () => {
    const plugins = routingPlugins([domains], routing, undefined);
    expect(plugins.unprefixed).toEqual(["en", "de", "fr"]);
    const s = plugins.scope(request({ host: "B.test" }));
    expect(s.scope).toEqual({ defaultLocale: "de", locales: ["de"] });
    expect(s.destOf!("en", 0)).toEqual({ d: "en", o: "https://a.test" });
    // a forwarded host is ignored without trustForwardedHost
    expect(
      plugins.scope(request({ host: "a.test", "x-forwarded-host": "b.test" })).scope?.defaultLocale,
    ).toBe("en");
    expect(
      routingPlugins([domains], { ...routing, trustForwardedHost: true }, undefined).scope(
        request({ host: "a.test", "x-forwarded-host": "b.test" }),
      ).scope?.defaultLocale,
    ).toBe("de");
  });
  it("without plugins: U as before, an empty scope, no headers", () => {
    const none = routingPlugins(undefined, { ...R, localePrefix: "never" }, undefined);
    expect(none.unprefixed).toEqual(LOCALES);
    expect(none.scope(request({ host: "a.test" }))).toEqual({});
    expect(none.continued(request({}), {}, { locale: "en", path: "/x" })).toEqual({});
  });
});

describe("hasUrl judges with the destination (review S2)", () => {
  it('is exactly pageUrl(..., { op, dest }) !== "" for every op and destination', async () => {
    const { compilePathnames, hasUrl, pageUrl, templateRef } = await import("../src/index");
    const c = compilePathnames({ "/[section]/x": {}, "/about": { de: "/ueber" } }, false)!;
    const refs = [
      templateRef(c, "/[section]/x", { section: "fr" }),
      templateRef(c, "/[section]/x", { section: "news" }),
      { key: "/about", captures: {} },
    ];
    // de unprefixed on b.test: `/fr/x` would be read as fr's prefix there (S2)
    expect(pageUrl(c, R, refs[0]!, "de", { dest: { d: "de" } })).toBe("");
    expect(hasUrl(c, R, refs[0]!, "de", 0, { d: "de" })).toBe(false);
    for (const host of ["a.test", "b.test", "c.test:8080", "x.test"]) {
      const destOf = domainDestOf(DOMAINS, "en", host, "https:");
      for (const ref of refs)
        for (const l of LOCALES)
          for (const op of [0, 1, 2] as const)
            expect(hasUrl(c, R, ref, l, op, destOf(l, op))).toBe(
              pageUrl(c, R, ref, l, { op, dest: destOf(l, op) }) !== "",
            );
    }
  });
});

describe("domain_host names the field, never the rejected value", () => {
  it("a full URL with user info: the message has none of it", () => {
    let error: Error | undefined;
    try {
      validateDomains(
        [{ domain: "https://user:SECRET@a.test/x", defaultLocale: "en", locales: LOCALES }],
        LOCALES,
        "@comvi/next",
      );
    } catch (e) {
      error = e as Error;
    }
    expect(error).toMatchObject({ code: "domain_host" });
    expect(error!.message).toContain("domains[0].domain");
    expect(error!.message).not.toMatch(/SECRET|user|a\.test/);
  });
});

describe("review N2: hosts a browser's Host can never equal are rejected at configuration", () => {
  it.each([
    ["the scheme's default port 443", "a.test:443", /port of its scheme/],
    ["the scheme's default port 80", "a.test:80", /port of its scheme/],
    ["port 0", "a.test:0", /1 to 65535/],
    ["a port out of range", "a.test:70000", /1 to 65535/],
    ["a malformed IPv6", "[::g]", /IPv6/],
    ["a path", "a.test/x", /must be a host name/],
    ["user info", "u@a.test", /must be a host name/],
    ["whitespace", "a .test", /must be a host name/],
    ["non-ASCII", "bücher.test", /punycode/],
  ])("%s", (_why, domain, message) => {
    expect(() =>
      validateDomains([{ domain, defaultLocale: "en", locales: LOCALES }], LOCALES, "@comvi/next"),
    ).toThrow(
      expect.objectContaining({ code: "domain_host", message: expect.stringMatching(message) }),
    );
  });
  it("accepts a port, an IPv6 address and punycode", () => {
    for (const domain of ["a.test:3000", "[::1]:3000", "xn--bcher-kva.test", "localhost"])
      expect(() =>
        validateDomains(
          [{ domain, defaultLocale: "en", locales: LOCALES }],
          LOCALES,
          "@comvi/next",
        ),
      ).not.toThrow();
  });
});

describe("review N3, N4: no loop on an unvalidated config; an empty forwarded value falls back", () => {
  it("navigation to a locale whose home is this host stays relative", () => {
    // unvalidated: a.test is fr's home by its default, but does not list fr
    const broken = [{ domain: "a.test", defaultLocale: "fr", locales: ["en"] }];
    expect(domainDestOf(broken, "en", "a.test", "https:")("fr", 0)).toEqual({ d: "fr" });
    expect(domainDestOf(broken, "en", "a.test", "https:")("fr", 2).o).toBe("https://a.test");
  });
  it("an empty first X-Forwarded-Host value is Host", () => {
    expect(requestHost("a.test", ", b.test", true)).toBe("a.test");
    expect(requestHost("a.test", " ", true)).toBe("a.test");
  });
});

describe("review S1: `false` with domains", () => {
  const u = domainsUnprefixed("as-needed", LOCALES, "en", DOMAINS);
  const check = (map: object) => () =>
    validatePathnames(map, LOCALES, "@comvi/next", {
      emptyRest: false,
      unprefixed: u,
      domains: DOMAINS,
      defaultLocale: "en",
    });
  it("a domain default switched off is rejected, naming the domain and why", () => {
    expect(check({ "/about": { de: false } })).toThrow(
      expect.objectContaining({
        code: "domain_default_false",
        message: expect.stringMatching(
          /\["de"\]`.*share one unprefixed route table.*the default of `b\.test`/,
        ),
      }),
    );
    expect(check({ "/about": { en: false } })).toThrow(
      expect.objectContaining({
        code: "domain_default_false",
        message: expect.stringMatching(/the top `defaultLocale`, the default of `a\.test`/),
      }),
    );
  });
  it("a locale that is no domain's default may be false", () => {
    const four = [...LOCALES, "uk"];
    const d = [
      ...DOMAINS.slice(0, 2),
      { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr", "uk"] },
    ];
    expect(() =>
      validatePathnames({ "/about": { uk: false } }, four, "@comvi/next", {
        emptyRest: false,
        unprefixed: domainsUnprefixed("as-needed", four, "en", d),
        domains: d,
        defaultLocale: "en",
      }),
    ).not.toThrow();
  });
});

describe("review S4b: the app's own detector with domains", () => {
  it("a valid answer the host serves is kept; one it does not serve, or an invalid one, is the HOST's default", async () => {
    const { customLocale } = await import("../src/index");
    const scope = domainScope(DOMAINS, "b.test");
    expect(customLocale("de", LOCALES, "en", scope)).toEqual({ locale: "de", via: "custom" });
    expect(customLocale("en", LOCALES, "en", scope)).toEqual({ locale: "de", via: "custom" });
    expect(customLocale("xx", LOCALES, "en", scope)).toEqual({ locale: "de", via: "custom" });
    expect(customLocale("fr", LOCALES, "en")).toEqual({ locale: "fr", via: "custom" });
    expect(customLocale("xx", LOCALES, "en")).toEqual({ locale: "en", via: "custom" });
    expect(customLocale(undefined, LOCALES, "en", scope)).toBeUndefined();
  });
});
