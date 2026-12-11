/**
 * Alternates with domains and the `Link` header value (routing contract 5.9 `alternateLinks`,
 * 5.4; design note A.4, D.4, E6, E12): absolute URLs on each locale's home, `x-default` the top
 * default's home URL, a locale `false` or without a URL left out, translated values supported;
 * the header value from `Alternates` with the request origin for an app without domains, and
 * the plugin's rule on continued responses.
 */
import { describe, expect, it } from "vitest";
import {
  alternateLinks,
  alternatesOf,
  compilePathnames,
  domainDestOf,
  domains,
  LINK_HEADER_LIMIT,
  linkHeaderValue,
  pageUrl,
  pathAlternates,
  plainPageUrl,
  routingPlugins,
  templateRef,
  type DomainConfig,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test", defaultLocale: "fr", locales: ["fr"] },
];
const R = { defaultLocale: "en", localePrefix: "as-needed", locales: LOCALES } as const;
const c = compilePathnames(
  {
    "/about": { de: "/ueber-uns", fr: false },
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/admin": false,
  },
  false,
)!;
const seo = domainDestOf(DOMAINS, "en", "a.test", "https:");

describe("alternatesOf with domains: every URL on its locale's home", () => {
  it("absolute, prefix by the home's default, x-default the top default's home URL, false left out", () => {
    expect(alternatesOf(c, R, { key: "/about", captures: {} }, "de", true, undefined, seo)).toEqual(
      {
        canonical: "https://b.test/ueber-uns",
        languages: {
          en: "https://a.test/about",
          de: "https://b.test/ueber-uns",
          "x-default": "https://a.test/about",
        },
      },
    );
  });
  it("the same from every host (no `domain` input changes SEO)", () => {
    const fromC = domainDestOf(DOMAINS, "en", "c.test", "https:");
    const ref = templateRef(c, "/blog/[slug]", { slug: "x" });
    expect(alternatesOf(c, R, ref, "fr", true, undefined, fromC)).toEqual(
      alternatesOf(c, R, ref, "fr", true, undefined, seo),
    );
  });
  it("translated values", () => {
    const ref = templateRef(c, "/blog/[slug]", { slug: "hello" });
    expect(
      alternatesOf(c, R, ref, "en", true, { de: { slug: "hallo" } }, seo).languages,
    ).toMatchObject({ de: "https://b.test/artikel/hallo", en: "https://a.test/blog/hello" });
  });
  it("never with domains still lists every locale (langs true)", () => {
    const never = { ...R, localePrefix: "never" } as const;
    expect(
      Object.keys(
        alternatesOf(c, never, { key: "/about", captures: {} }, "en", true, undefined, seo)
          .languages!,
      ),
    ).toEqual(["en", "de", "x-default"]);
  });
  it("a page outside i18n has none", () => {
    expect(alternatesOf(c, R, { key: "/admin", captures: {} }, "en", true, undefined, seo)).toEqual(
      {},
    );
  });
  it("a path off the map: pathAlternates, the same rules", () => {
    expect(pathAlternates(R, "/shop/x", "en", true, seo)).toEqual({
      canonical: "https://a.test/shop/x",
      languages: {
        en: "https://a.test/shop/x",
        de: "https://b.test/shop/x",
        fr: "https://c.test/shop/x",
        "x-default": "https://a.test/shop/x",
      },
    });
    expect(pathAlternates(R, "/", "de", true).languages).toEqual({
      en: "/",
      de: "/de",
      fr: "/fr",
      "x-default": "/",
    });
  });
});

describe("linkHeaderValue", () => {
  it("absolute URLs, rel alternate, hreflang quoted, x-default included, in order", () => {
    expect(
      linkHeaderValue(
        { canonical: "/de/x", languages: { en: "/x", de: "/de/x", "x-default": "/x" } },
        "https://a.test/base",
      ),
    ).toBe(
      '<https://a.test/base/x>; rel="alternate"; hreflang="en", <https://a.test/base/de/x>; rel="alternate"; hreflang="de", <https://a.test/base/x>; rel="alternate"; hreflang="x-default"',
    );
  });
  it("an absolute URL stays; no character closes the entry early", () => {
    expect(
      linkHeaderValue({ languages: { de: 'https://b.test/a>b"c dü', en: "/<x>" } }, "http://h"),
    ).toBe(
      '<https://b.test/a%3Eb%22c%20d%C3%BC>; rel="alternate"; hreflang="de", <http://h/%3Cx%3E>; rel="alternate"; hreflang="en"',
    );
  });
  it("no languages, no header", () => {
    expect(linkHeaderValue({ canonical: "/x" }, "https://a.test")).toBeUndefined();
    expect(linkHeaderValue({}, "https://a.test")).toBeUndefined();
  });
});

describe("the alternateLinks plugin on a continued response", () => {
  const request = (headers: Record<string, string>) => ({
    header: (n: string) => headers[n],
    protocol: "https:",
  });
  it("without domains: the configured origin (review S5: never a request header)", () => {
    const p = routingPlugins([alternateLinks({ origin: "https://shop.test" })], R, c);
    const req = request({ host: "Other.test", "x-forwarded-host": "evil.test" });
    expect(
      p.continued(req, p.scope(req), {
        locale: "en",
        ref: { key: "/about", captures: {} },
        path: "/about",
      }),
    ).toEqual({
      Link: '<https://shop.test/about>; rel="alternate"; hreflang="en", <https://shop.test/de/ueber-uns>; rel="alternate"; hreflang="de", <https://shop.test/about>; rel="alternate"; hreflang="x-default"',
    });
  });
  it("with the domains plugin: each locale's home, whatever the host", () => {
    const p = routingPlugins([domains, alternateLinks()], { ...R, domains: DOMAINS }, c);
    const req = request({ host: "b.test" });
    const link = p.continued(req, p.scope(req), { locale: "de", path: "/shop" }).Link!;
    expect(link).toContain('<https://c.test/shop>; rel="alternate"; hreflang="fr"');
    expect(link).toContain('<https://a.test/shop>; rel="alternate"; hreflang="x-default"');
  });
  it("never without domains, or no origin without domains: no header", () => {
    const never = routingPlugins(
      [alternateLinks({ origin: "https://a.test" })],
      { ...R, localePrefix: "never" },
      c,
    );
    expect(never.continued(request({ host: "a.test" }), {}, { locale: "en", path: "/x" })).toEqual(
      {},
    );
    const p = routingPlugins([alternateLinks()], R, c);
    expect(p.continued(request({ host: "a.test" }), {}, { locale: "en", path: "/x" })).toEqual({});
  });
  it("a page disabled in the locale or outside i18n: no header", () => {
    const p = routingPlugins([alternateLinks({ origin: "https://a.test" })], R, c);
    const req = request({ host: "a.test" });
    expect(
      p.continued(req, {}, { locale: "fr", ref: { key: "/about", captures: {} }, path: "/about" }),
    ).toEqual({});
    expect(
      p.continued(req, {}, { locale: "en", ref: { key: "/admin", captures: {} }, path: "/admin" }),
    ).toEqual({});
  });
});

describe("plainPageUrl is pageUrl without values (the header's Edge path brings no encoder)", () => {
  it("every page, locale, op, with and without a destination", () => {
    const refs = [
      { key: "/about", captures: {} },
      { key: "/admin", captures: {} },
      templateRef(c, "/blog/[slug]", { slug: "x" }),
      templateRef(c, "/blog/[slug]", { slug: "de" }),
    ];
    for (const ref of refs)
      for (const l of LOCALES)
        for (const op of [0, 1, 2] as const)
          for (const dest of [undefined, seo(l, op)])
            expect(plainPageUrl(c, R, ref, l, { op, dest })).toBe(
              pageUrl(c, R, ref, l, { op, dest }),
            );
  });
});

describe("review N7: never + domains, two locales of one domain share one URL", () => {
  const D2: DomainConfig[] = [
    { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
    { domain: "c.test", defaultLocale: "fr", locales: ["fr"] },
  ];
  const never = { ...R, localePrefix: "never" } as const;
  const seo2 = domainDestOf(D2, "en", "a.test", "https:");
  it("only the domain default's hreflang names that URL (two hreflang values for one URL is invalid)", () => {
    const want = {
      en: "https://a.test/about",
      fr: "https://c.test/about",
      "x-default": "https://a.test/about",
    };
    const shop = compilePathnames({ "/about": {} }, false)!;
    expect(
      alternatesOf(shop, never, { key: "/about", captures: {} }, "en", true, undefined, seo2)
        .languages,
    ).toEqual(want);
    // a translated path is another URL: both stay
    expect(
      alternatesOf(c, never, { key: "/about", captures: {} }, "en", true, undefined, seo2)
        .languages,
    ).toEqual({
      en: "https://a.test/about",
      de: "https://a.test/ueber-uns",
      "x-default": "https://a.test/about",
    });
    expect(pathAlternates(never, "/about", "de", true, seo2).languages).toEqual(want);
    const p = routingPlugins([domains, alternateLinks()], { ...never, domains: D2 }, c);
    const req = { header: (n: string) => ({ host: "a.test" })[n as "host"], protocol: "https:" };
    expect(p.continued(req, p.scope(req), { locale: "de", path: "/x" }).Link).toBe(
      '<https://a.test/x>; rel="alternate"; hreflang="en", <https://c.test/x>; rel="alternate"; hreflang="fr", <https://a.test/x>; rel="alternate"; hreflang="x-default"',
    );
  });
});

describe("the Link header is bounded (release security review N2)", () => {
  const request = { header: () => undefined, protocol: "https:" };
  const many = Array.from({ length: 50 }, (_, i) => "l" + i);
  const R50 = { defaultLocale: "l0", localePrefix: "as-needed", locales: many } as const;
  /** The plugin over a routing whose `locales` reads are counted: one read per URL built. */
  function counted(routing: typeof R50 | typeof R) {
    const reads = { n: 0 };
    const locales = new Proxy([...routing.locales], {
      get: (t, k, r) => (
        typeof k === "string" && /^\d+$/.test(k) && reads.n++,
        Reflect.get(t, k, r)
      ),
    });
    const p = routingPlugins(
      [alternateLinks({ origin: "https://a.test" })],
      { ...routing, locales },
      c,
    );
    return { p, reads };
  }
  it(`a value over ${LINK_HEADER_LIMIT} bytes is not sent; one under it is`, () => {
    for (const [routing, length] of [
      [R, 1200],
      [R50, 60],
      [R50, 15_000],
      [R, 3000],
    ] as const) {
      const { p } = counted(routing);
      const path = "/" + "a".repeat(length);
      const link = p.continued(request, {}, { locale: routing.defaultLocale, path }).Link;
      const full = (routing.locales.length + 1) * (path.length + 40);
      if (full > LINK_HEADER_LIMIT + 2000) expect(link, `${length}`).toBeUndefined();
      if (link)
        expect(new TextEncoder().encode(link).length).toBeLessThanOrEqual(LINK_HEADER_LIMIT);
    }
    // under the bound: sent
    expect(counted(R).p.continued(request, {}, { locale: "en", path: "/short" }).Link).toBeTruthy();
  });
  it("bytes, not characters: a path of readable characters is measured encoded", () => {
    const { p } = counted(R);
    // 700 × `ü` is 700 characters, 4,200 bytes once percent-encoded, per URL
    expect(
      p.continued(request, {}, { locale: "en", path: "/" + "ü".repeat(700) }).Link,
    ).toBeUndefined();
  });
  it("decided before the URLs are built: a long path costs no URL build", () => {
    const { p, reads } = counted(R50);
    expect(
      p.continued(request, {}, { locale: "l0", path: "/" + "|".repeat(12_000) }).Link,
    ).toBeUndefined();
    expect(reads.n).toBe(0);
    const short = counted(R50);
    short.p.continued(request, {}, { locale: "l0", path: "/x" });
    expect(short.reads.n).toBeGreaterThanOrEqual(50);
  });
});
