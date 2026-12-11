/**
 * A domain's own `localePrefix` (next-intl 4 `domains[].localePrefix`): the domain's mode decides
 * the URLs whose destination is that domain (`Dest.m`, `prefixAt`); the routing's mode decides
 * the rest. Validation (`modes`: Next only; Nuxt keeps `later`), the destinations, the shared
 * unprefixed table, the host's scope for selection, the transit prefix to a `never` domain, the
 * cross-domain redirect, SEO alternates, and a differential: on its own host a domain in mode M
 * produces exactly the URLs the routing would in global mode M with that domain's default.
 */
import { describe, expect, it } from "vitest";
import {
  checkUse,
  domainDestOf,
  domainRedirectUrl,
  domains,
  domainsUnprefixed,
  finishUrl,
  homeOf,
  incomingOp,
  normalizeRoutingOptions,
  pathAlternates,
  PREFIX_MODES,
  routingPlugins,
  selectLocale,
  slugLocale,
  compilePathnames,
  validateDomains,
  type DomainConfig,
  type LocaleDetectionSource,
  type LocalePrefixMode,
  type UrlOp,
} from "../src/index";

const LOCALES = ["en", "de", "fr", "it"];
/** a.test `always` (en, de), b.test inherits `as-needed` (home of de), c.test `never` (fr, it). */
const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: "always" },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" },
];
const R = { defaultLocale: "en", localePrefix: "as-needed", locales: LOCALES } as const;
const on = (host?: string, ds = DOMAINS) => domainDestOf(ds, "en", host, "https:");
const url = (host: string | undefined, locale: string, op: UrlOp = 0, path = "/about") =>
  finishUrl(R, path, locale, { op, dest: on(host)(locale, op) });
const message = (f: () => void) => {
  try {
    f();
  } catch (e) {
    return (e as { code: string }).code + ": " + (e as Error).message;
  }
  return "";
};

describe("validation", () => {
  const check = (localePrefix: unknown, modes?: boolean) => () =>
    validateDomains(
      [{ domain: "a.test", defaultLocale: "en", locales: ["en"], localePrefix }],
      ["en"],
      "@comvi/next",
      "",
      modes,
    );
  it("with `modes` (Next): each of the four modes, or unset", () => {
    for (const m of PREFIX_MODES) expect(check(m, true)).not.toThrow();
    expect(check(undefined, true)).not.toThrow();
  });
  it("with `modes`: anything else is invalid_value, listing the modes", () => {
    expect(message(check("prefix_and_default", true))).toBe(
      'invalid_value: [@comvi/next] `domains[0].localePrefix` must be one of "always", "as-needed", "never", "prefix-and-default".',
    );
    expect(check({ mode: "always" }, true)).toThrow(
      expect.objectContaining({ code: "invalid_value" }),
    );
  });
  it("without `modes` (Nuxt's call): later, whatever the value", () => {
    expect(check("always")).toThrow(expect.objectContaining({ code: "later" }));
  });
  it("`use` (Next's check) passes `modes`", () => {
    expect(() => checkUse({ ...R, domains: DOMAINS }, [domains], "@comvi/next")).not.toThrow();
    expect(() =>
      checkUse(
        {
          ...R,
          domains: [{ ...DOMAINS[0], localePrefix: "sometimes" as never }, ...DOMAINS.slice(1)],
        },
        [domains],
        "@comvi/next",
      ),
    ).toThrow(expect.objectContaining({ code: "invalid_value" }));
  });
});

describe("destinations carry the domain's own mode", () => {
  it("here, the home elsewhere, and none where the domain has none", () => {
    expect(on("a.test")("de", 0)).toEqual({ d: "en", m: "always" });
    expect(on("a.test")("it", 0)).toEqual({ d: "fr", o: "https://c.test", m: "never" });
    expect(on("c.test")("de", 0)).toEqual({ d: "de", o: "https://b.test" });
    expect(on("b.test")("de", 2)).toEqual({ d: "de", o: "https://b.test" });
    // an unknown host: as without domains, the routing's mode
    expect(on("x.test")("en", 0)).toEqual({ d: "en" });
  });
  it("the host's scope names the mode only when the domain has its own", () => {
    const plugins = routingPlugins([domains], { ...R, domains: DOMAINS }, undefined);
    const scope = (host: string) =>
      plugins.scope({
        header: (n: string) => (n === "host" ? host : undefined),
        protocol: "https:",
      }).scope;
    expect(scope("c.test")).toEqual({
      defaultLocale: "fr",
      locales: ["fr", "it"],
      localePrefix: "never",
    });
    expect(scope("b.test")).toEqual({ defaultLocale: "de", locales: ["de"] });
  });
});

describe("URLs by the destination's mode", () => {
  it("navigate (op 0) on the host: a.test always, b.test as-needed, c.test never", () => {
    expect(url("a.test", "en")).toBe("/en/about");
    expect(url("a.test", "de")).toBe("/de/about");
    expect(url("a.test", "en", 0, "/")).toBe("/en");
    expect(url("b.test", "de")).toBe("/about");
    expect(url("c.test", "fr")).toBe("/about");
    expect(url("c.test", "it")).toBe("/about");
  });
  it("a named switch (op 1) carries the prefix in every mode, the domain's `never` too", () => {
    expect(url("c.test", "it", 1)).toBe("/it/about");
    expect(url("c.test", "fr", 1)).toBe("/fr/about");
    expect(url("b.test", "de", 1)).toBe("/de/about");
  });
  it("to another domain: its mode; under its `never` the transit prefix, its default too", () => {
    expect(url("c.test", "en")).toBe("https://a.test/en/about");
    expect(url("c.test", "de")).toBe("https://b.test/about");
    expect(url("a.test", "it")).toBe("https://c.test/it/about");
    expect(url("a.test", "fr")).toBe("https://c.test/fr/about");
    expect(url("b.test", "fr", 1)).toBe("https://c.test/fr/about");
  });
  it("SEO (op 2): the home's mode, unprefixed under `never` (one URL per page)", () => {
    expect(url("c.test", "en", 2)).toBe("https://a.test/en/about");
    expect(url("a.test", "it", 2)).toBe("https://c.test/about");
    expect(url("a.test", "de", 2)).toBe("https://b.test/about");
  });
  it("an unknown host keeps the routing's mode", () => {
    expect(url("x.test", "en")).toBe("/about");
    expect(url("x.test", "it")).toBe("/it/about");
  });
  it("a mode forced on the URL (a page outside i18n) wins over the domain's", () => {
    const outside = { ...R, m: "never" } as const;
    expect(finishUrl(outside, "/admin", "en", { dest: on("a.test")("en", 0) })).toBe("/admin");
    expect(finishUrl(outside, "/admin", "en", { op: 2, dest: on("c.test")("en", 2) })).toBe(
      "https://a.test/admin",
    );
  });
  it("the cross-domain redirect always names the locale, `never` domain included", () => {
    expect(domainRedirectUrl(R, "/about", "fr", on("a.test")("fr", 0))).toBe(
      "https://c.test/fr/about",
    );
    expect(domainRedirectUrl(R, "/about", "de", on("c.test")("de", 0))).toBe(
      "https://b.test/de/about",
    );
  });
  it("incomingOp reads the destination's mode (a prefix-and-default domain keeps /de)", () => {
    expect(incomingOp(R, "de", "de", { d: "de", m: "prefix-and-default" })).toBe(1);
    expect(incomingOp(R, "de", "de", { d: "de" })).toBe(0);
    expect(
      incomingOp({ ...R, localePrefix: "prefix-and-default" }, "de", "de", {
        d: "de",
        m: "always",
      }),
    ).toBe(0);
  });
});

describe("a domain in mode M on its own host ≡ the routing in global mode M", () => {
  const paths = ["/", "/about", "/a/b/"];
  for (const m of PREFIX_MODES as LocalePrefixMode[])
    for (const top of PREFIX_MODES as LocalePrefixMode[])
      it(`domain ${m} under ${top}`, () => {
        const ds: DomainConfig[] = [
          { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: m },
          { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"] },
        ];
        const routing = { ...R, localePrefix: top };
        const global = { ...R, localePrefix: m, defaultLocale: "en" };
        const destOf = domainDestOf(ds, "en", "a.test", "https:");
        for (const p of paths)
          for (const l of ["en", "de"])
            for (const op of [0, 1, 2] as const) {
              const dest = destOf(l, op);
              expect(finishUrl(routing, p, l, { op, dest })).toBe(
                (dest.o || "") + finishUrl(global, p, l, { op }),
              );
            }
      });
});

describe("the shared unprefixed table, per domain mode", () => {
  it("each domain's unprefixed locales in its mode, the top default by the top mode", () => {
    expect(domainsUnprefixed("as-needed", LOCALES, "en", DOMAINS)).toEqual([
      "en",
      "de",
      "fr",
      "it",
    ]);
    expect(domainsUnprefixed("always", LOCALES, "en", DOMAINS)).toEqual(["fr", "it"]);
    expect(domainsUnprefixed("always", LOCALES, "en", DOMAINS.slice(0, 2))).toBeUndefined();
    expect(
      domainsUnprefixed("always", LOCALES, "en", [
        { domain: "a.test", defaultLocale: "en", locales: ["en", "fr", "it"] },
        { domain: "b.test", defaultLocale: "de", locales: ["de"], localePrefix: "as-needed" },
        {
          domain: "c.test",
          defaultLocale: "fr",
          locales: ["fr"],
          localePrefix: "prefix-and-default",
        },
      ]),
    ).toEqual(["de", "fr"]);
    // a top-level never: every locale, whatever the domains say
    expect(domainsUnprefixed("never", LOCALES, "en", DOMAINS)).toEqual(LOCALES);
  });
  it("the plugin hands the same list on", () => {
    expect(routingPlugins([domains], { ...R, domains: DOMAINS }, undefined).unprefixed).toEqual([
      "en",
      "de",
      "fr",
      "it",
    ]);
  });
});

describe("selection on a domain with its own mode", () => {
  const config = normalizeRoutingOptions({ locales: LOCALES, defaultLocale: "en" });
  const cookie = (value: string) => (source: LocaleDetectionSource) =>
    source === "cookie" ? value : undefined;
  it("under the domain's `never` an unprefixed path is no implied default: detection reads on", () => {
    const scope = { defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" } as const;
    expect(selectLocale(config, "/about", cookie("it"), undefined, { scope })).toEqual({
      locale: "it",
      via: "detected",
    });
    // the same host in the routing's as-needed: the unprefixed path IS its default
    const inherit = { defaultLocale: "fr", locales: ["fr", "it"] };
    expect(selectLocale(config, "/about", cookie("it"), undefined, { scope: inherit })).toEqual({
      locale: "fr",
      via: "implied",
    });
  });
});

describe("SEO alternates with a `never` domain", () => {
  it("one hreflang per URL: the domain's default keeps its shared URL", () => {
    expect(homeOf(DOMAINS, "it")?.domain).toBe("c.test");
    expect(pathAlternates(R, "/about", "en", true, on("a.test")).languages).toEqual({
      en: "https://a.test/en/about",
      de: "https://b.test/about",
      fr: "https://c.test/about",
      "x-default": expect.any(String),
    });
  });
});

describe('a page outside i18n (`m: "never"`) on another domain: no transit prefix', () => {
  it.each(PREFIX_MODES)("routing %s: the page's one URL on the destination", (mode) => {
    const routing = { ...R, localePrefix: mode as LocalePrefixMode, m: "never" as const };

    const out = finishUrl(routing, "/admin", "fr", { dest: { d: "fr", o: "https://c.test" } });

    expect(out).toBe("https://c.test/admin");
  });
});

describe("slugLocale among the request domain's locales", () => {
  const c = compilePathnames(
    {
      "/contact": { en: "/info", fr: "/contact", it: "/contatto" },
      "/about": { fr: "/a-propos", it: "/info" },
    },
    false,
  )!;

  it("a slug two locales share names none among every locale", () => {
    const locale = slugLocale(c, "/info");

    expect(locale).toBeUndefined();
  });

  it("among the domain's locales (fr, it), the slug IT alone uses there names IT", () => {
    const locale = slugLocale(c, "/info", ["fr", "it"]);

    expect(locale).toBe("it");
  });

  it("among locales that have no such slug: none", () => {
    const locale = slugLocale(c, "/info", ["fr"]);

    expect(locale).toBeUndefined();
  });
});
