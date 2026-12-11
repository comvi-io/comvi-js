// @vitest-environment node
/**
 * Routing contract 5.9 in `@comvi/next` (lot D1-Next D): the `Link` header. `alternateLinks`
 * comes from `@comvi/next/middleware` (and `/proxy`) into `createMiddleware`'s `use`, beside the
 * routing's: `createMiddleware({ ...routing, use: [...routing.use, alternateLinks({ origin })] })`.
 * Every CONTINUED response (`next()` or a rewrite) of a page the routing serves carries it:
 * absolute URLs (on `origin`, or each locale's home with domains), `x-default`, no locale where
 * the page is `false`; never a redirect, the routing's own 404 or a page outside i18n, and never
 * built from `Host` or `X-Forwarded-Host`.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { alternateLinks, createMiddleware } from "../src/middleware";
import { alternateLinks as fromProxy } from "../src/proxy";
import type { MiddlewareConfig } from "../src/middleware/types";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";

const BASE = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" }, "/only": { de: false }, "/admin": false },
} as const;
const ORIGIN = "https://example.com";
const withLinks = (extra: Partial<MiddlewareConfig> = {}): MiddlewareConfig => ({
  ...(BASE as unknown as MiddlewareConfig),
  ...extra,
  use: [...(extra.use ?? []), alternateLinks({ origin: ORIGIN })],
});

function hit(config: MiddlewareConfig, path: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(`${ORIGIN}${path}`, {
    headers: { host: "example.com", "sec-fetch-dest": "document", ...headers },
  });
  const response = createMiddleware(config)(request);
  return {
    status: response.status,
    rewrite: response.headers.get("x-middleware-rewrite"),
    link: response.headers.get("link"),
  };
}

/** The URLs of a `Link` header value, parsed, by hreflang. */
function parse(link: string | null): Record<string, URL> {
  const out: Record<string, URL> = {};
  for (const m of (link ?? "").matchAll(/<([^>]+)>; rel="alternate"; hreflang="([^"]+)"/g))
    out[m[2]!] = new URL(m[1]!);
  return out;
}

describe("5.9: the Link header without domains", () => {
  it("alternateLinks is exported from /middleware and /proxy (one function)", () => {
    expect(fromProxy).toBe(alternateLinks);
  });

  it("on a continued response: absolute on the configured origin, x-default, every locale", () => {
    const r = hit(withLinks(), "/about");
    expect(r.status).toBe(200);
    expect(r.link).toBe(
      '<https://example.com/about>; rel="alternate"; hreflang="en", <https://example.com/de/ueber-uns>; rel="alternate"; hreflang="de", <https://example.com/fr/about>; rel="alternate"; hreflang="fr", <https://example.com/about>; rel="alternate"; hreflang="x-default"',
    );
  });

  it("on a rewrite to another locale, and on a path off the map", () => {
    expect(Object.keys(parse(hit(withLinks(), "/de/ueber-uns").link))).toEqual([
      "en",
      "de",
      "fr",
      "x-default",
    ]);
    expect(parse(hit(withLinks(), "/fr/contact").link).de!.href).toBe(
      "https://example.com/de/contact",
    );
  });

  it("a locale where the page is false is left out", () => {
    expect(Object.keys(parse(hit(withLinks(), "/only").link))).toEqual(["en", "fr", "x-default"]);
  });

  it("none on a redirect, the routing's own 404, a page outside i18n, or under never", () => {
    expect(hit(withLinks(), "/en/about").link).toBeNull();
    expect(hit(withLinks(), "/de/only").link).toBeNull();
    expect(hit(withLinks(), "/admin").link).toBeNull();
    expect(
      hit(
        withLinks({ localePrefix: "never", pathnames: { "/about": { de: "/ueber-uns" } } }),
        "/about",
      ).link,
    ).toBeNull();
  });

  it("never built from Host or X-Forwarded-Host", () => {
    // (trustForwardedHost needs domains: without them it is trust_without_domains)
    const r = hit(withLinks({}), "/about", {
      host: "evil.test",
      "x-forwarded-host": "evil.test",
    });
    for (const url of Object.values(parse(r.link))) expect(url.origin).toBe(ORIGIN);
  });

  it("none without alternateLinks", () => {
    expect(hit(BASE as unknown as MiddlewareConfig, "/about").link).toBeNull();
  });

  it("5.11: /en/about is 200 and its header names /about for en and x-default", () => {
    const links = parse(hit(withLinks({ localePrefix: "prefix-and-default" }), "/en/about").link);
    expect(links.en!.pathname).toBe("/about");
    expect(links["x-default"]!.pathname).toBe("/about");
  });

  it("5.6: a custom prefix in the URL, the code in hreflang", () => {
    const links = parse(hit(withLinks({ localePrefixes: { fr: "/f" } }), "/about").link);
    expect(links.fr!.pathname).toBe("/f/about");
  });
});

describe("5.9: the Link header with domains", () => {
  const DOMAINS = [
    { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr"] },
  ];
  const D = {
    ...(BASE as unknown as MiddlewareConfig),
    pathnames: { "/about": { de: "/ueber-uns" } },
    domains: DOMAINS,
    use: [domains(), alternateLinks()],
  };

  it("each locale on its home, x-default the top default's home", () => {
    const r = hit(D, "/ueber-uns", { host: "b.test" });
    expect(r.link).toBe(
      '<https://a.test/about>; rel="alternate"; hreflang="en", <https://b.test/ueber-uns>; rel="alternate"; hreflang="de", <https://c.test:8080/about>; rel="alternate"; hreflang="fr", <https://a.test/about>; rel="alternate"; hreflang="x-default"',
    );
  });

  it("a hostile Host gives no URL outside the configured hosts", () => {
    const hosts = new Set(DOMAINS.map((d) => d.domain));
    for (const host of ["evil.test", "a.test@evil.test", "evil.test/x"])
      for (const url of Object.values(parse(hit(D, "/about", { host }).link)))
        expect(hosts.has(url.host), url.href).toBe(true);
  });

  it("no Link on the cross-domain redirect", () => {
    expect(hit(D, "/fr/about", { host: "b.test" })).toMatchObject({ status: 307, link: null });
  });
});

describe("5.9: configuration", () => {
  it("without domains origin is required (link_origin); with domains it is an error", () => {
    expect(() =>
      createMiddleware({ ...(BASE as unknown as MiddlewareConfig), use: [alternateLinks()] }),
    ).toThrow(expect.objectContaining({ code: "link_origin" }));
    expect(() =>
      createMiddleware({
        ...(BASE as unknown as MiddlewareConfig),
        use: [alternateLinks({ origin: "https://example.com/path" })],
      }),
    ).toThrow(expect.objectContaining({ code: "link_origin" }));
    expect(() =>
      createMiddleware({
        ...(BASE as unknown as MiddlewareConfig),
        domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de", "fr"] }],
        use: [domains(), alternateLinks({ origin: ORIGIN })],
      }),
    ).toThrow(expect.objectContaining({ code: "link_origin" }));
  });

  it("in the routing's use it is use_place (the client would ship it)", () => {
    expect(() =>
      defineRouting({
        locales: ["en"],
        defaultLocale: "en",
        use: [alternateLinks({ origin: ORIGIN })],
      }),
    ).toThrow(expect.objectContaining({ code: "use_place" }));
  });

  it("alternateLinks as a key is unknown, pointing to use", () => {
    expect(() =>
      createMiddleware({ locales: ["en"], defaultLocale: "en", alternateLinks: true } as never),
    ).toThrow(
      "`alternateLinks` is not an option: put `alternateLinks()` in `createMiddleware`'s `use`: `createMiddleware({ ...routing, use: [...routing.use, alternateLinks()] })`",
    );
  });
});
