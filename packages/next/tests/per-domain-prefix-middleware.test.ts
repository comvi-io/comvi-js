// @vitest-environment node
/**
 * A domain's own `localePrefix` in the middleware (next-intl 4: `domain.localePrefix ||
 * routing.localePrefix.mode`, `middleware/middleware.js`): on its host the domain's mode decides
 * the redirects, the rewrites and the cookie; a redirect to another domain is prefixed and the
 * destination applies ITS mode. A differential holds the whole rule: on its own host, for its own
 * locales, a domain in mode M answers exactly as an app in global mode M with that default.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { alternateLinks, createMiddleware } from "../src/middleware";
import type { MiddlewareConfig } from "../src/middleware/types";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";
import type { LocalePrefixMode } from "../src/routing/types";

const MODES: LocalePrefixMode[] = ["always", "as-needed", "never", "prefix-and-default"];
const BASE = { locales: ["en", "de", "fr", "it"], defaultLocale: "en" };
/** a.test `always`, b.test inherits the routing's `as-needed`, c.test `never`. */
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: "always" },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" },
] as const;
const D: MiddlewareConfig = { ...BASE, domains: DOMAINS, use: [domains()] };

function hit(config: MiddlewareConfig, path: string, host: string, cookie?: string) {
  const request = new NextRequest(`https://${host}${path}`, {
    headers: { host, "sec-fetch-dest": "document" },
  } as never);
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const location = response.headers.get("location");
  const rewrite = response.headers.get("x-middleware-rewrite");
  return {
    status: response.status,
    location,
    // host-free, for the differential
    to: location ? new URL(location).pathname + new URL(location).search : null,
    rewrite: rewrite ? new URL(rewrite).pathname : null,
    locale: response.headers.get("x-comvi-locale"),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
    link: response.headers.get("link"),
  };
}

describe("configuration", () => {
  it("defineRouting and createMiddleware take a domain's mode; a wrong one is invalid_value", () => {
    expect(() => defineRouting({ ...BASE, domains: DOMAINS, use: [domains()] })).not.toThrow();
    expect(() => createMiddleware(D)).not.toThrow();
    const bad = [{ ...DOMAINS[0], localePrefix: "sometimes" }, ...DOMAINS.slice(1)];
    expect(() => defineRouting({ ...BASE, domains: bad as never, use: [domains()] })).toThrow(
      expect.objectContaining({
        code: "invalid_value",
        message:
          '[@comvi/next] `domains[0].localePrefix` must be one of "always", "as-needed", "never", "prefix-and-default".',
      }),
    );
  });
});

describe("on each host, its own mode", () => {
  it("a.test (always): the default is prefixed, an unprefixed path redirects", () => {
    expect(hit(D, "/about", "a.test")).toMatchObject({
      status: 307,
      location: "https://a.test/en/about",
    });
    expect(hit(D, "/en/about", "a.test")).toMatchObject({
      status: 200,
      locale: "en",
      rewrite: null,
    });
  });
  it("b.test (inherits as-needed): the default's prefix is dropped and recorded", () => {
    expect(hit(D, "/de/about", "b.test")).toMatchObject({
      status: 307,
      location: "https://b.test/about",
      cookie: "de",
    });
    expect(hit(D, "/about", "b.test")).toMatchObject({ status: 200, locale: "de" });
  });
  it("c.test (never): every prefix is dropped and recorded; the cookie picks the locale", () => {
    expect(hit(D, "/it/about", "c.test")).toMatchObject({
      status: 307,
      location: "https://c.test/about",
      cookie: "it",
    });
    expect(hit(D, "/about", "c.test", "it")).toMatchObject({
      status: 200,
      locale: "it",
      rewrite: "/it/about",
    });
    expect(hit(D, "/about", "c.test")).toMatchObject({ status: 200, locale: "fr" });
  });
  it("c.test (never): a localized slug names its locale, as under a global `never`", () => {
    const slugs: MiddlewareConfig = { ...D, pathnames: { "/about": { it: "/chi-siamo" } } };
    expect(hit(slugs, "/chi-siamo", "c.test")).toMatchObject({
      status: 200,
      locale: "it",
      rewrite: "/it/about",
    });
    // the cookie still wins over the slug
    expect(hit(slugs, "/about", "c.test", "it").locale).toBe("it");
  });
});

describe("across domains", () => {
  it("to a `never` domain: ONE 307, prefixed, no cookie; the destination drops and records", () => {
    expect(hit(D, "/it/about", "a.test")).toMatchObject({
      status: 307,
      location: "https://c.test/it/about",
      cookie: null,
    });
    expect(hit(D, "/fr/about", "b.test")).toMatchObject({
      status: 307,
      location: "https://c.test/fr/about",
      cookie: null,
    });
  });
  it("to an `always` domain from a `never` one: prefixed, and served there as it stands", () => {
    expect(hit(D, "/en/about", "c.test")).toMatchObject({
      status: 307,
      location: "https://a.test/en/about",
    });
    expect(hit(D, "/en/about", "a.test")).toMatchObject({ status: 200, locale: "en" });
  });
});

describe("the Link header", () => {
  it("each locale on its home in the home's mode; one hreflang per `never` URL", () => {
    const linked: MiddlewareConfig = { ...D, use: [domains(), alternateLinks()] };
    expect(hit(linked, "/en/about", "a.test").link).toBe(
      '<https://a.test/en/about>; rel="alternate"; hreflang="en", <https://b.test/about>; rel="alternate"; hreflang="de", <https://c.test/about>; rel="alternate"; hreflang="fr", <https://a.test/en/about>; rel="alternate"; hreflang="x-default"',
    );
  });
});

describe("a domain in mode M on its host ≡ an app in global mode M with that default", () => {
  const paths = ["/", "/about", "/en", "/en/about", "/de/", "/de/about?x=1"];
  for (const m of MODES)
    for (const top of MODES)
      it(`a.test ${m} under ${top}`, () => {
        const withDomains: MiddlewareConfig = {
          ...BASE,
          localePrefix: top,
          domains: [
            { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: m },
            { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"] },
          ],
          use: [domains()],
        };
        const global: MiddlewareConfig = {
          locales: ["en", "de"],
          defaultLocale: "en",
          localePrefix: m,
        };
        for (const path of paths)
          for (const cookie of [undefined, "en", "de"]) {
            const a = hit(withDomains, path, "a.test", cookie);
            const g = hit(global, path, "a.test", cookie);
            // the redirect targets, normalised (origin, path, query), the host included
            const target = (l: string | null) => l && new URL(l, "https://a.test").href;
            expect({ ...a, location: target(a.location) }, `${path} ${cookie}`).toEqual({
              ...g,
              location: target(g.location),
            });
          }
      });
});
