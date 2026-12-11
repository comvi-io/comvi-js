/**
 * The plugin values (review S3, S5, N5): `use` is a key of the ROUTING object;
 * `defineRouting({ …, domains: [...], use: [domains] })` and
 * `createMiddleware({ ...routing, use: [...(routing.use ?? []), alternateLinks({ origin })] })`.
 * - the `domains` plugin gives the middleware points AND a pure `destOf` factory for every URL
 *   producer, reached only through the plugin value (`routingDest`);
 * - `alternateLinks` is middleware-only: in the routing's `use` it is an error;
 * - without domains the `Link` header needs an explicit `origin` and never reflects a request
 *   header; with domains the configured origins are used and `origin` is an error;
 * - `use` accepts only the built-in plugins (by an internal brand), so it is no public plugin API.
 */
import { describe, expect, it } from "vitest";
import {
  alternateLinks,
  checkUse,
  compilePathnames,
  domains,
  pageUrl,
  routingDest,
  routingPlugins,
  type DomainConfig,
  type RoutingPlugin,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test", defaultLocale: "fr", locales: ["fr"] },
];
const R = { defaultLocale: "en", localePrefix: "as-needed", locales: LOCALES } as const;
const request = (headers: Record<string, string>) => ({
  header: (n: string) => headers[n],
  protocol: "https:",
});

describe("checkUse: where each plugin goes (S3), only the built-ins (N5)", () => {
  it("domains data needs the domains plugin in the routing's use", () => {
    expect(() =>
      checkUse({ domains: DOMAINS, locales: LOCALES }, undefined, "@comvi/next", "routing"),
    ).toThrow(expect.objectContaining({ code: "use_missing" }));
    expect(() =>
      checkUse({ domains: DOMAINS, locales: LOCALES }, [domains], "@comvi/next", "routing"),
    ).not.toThrow();
  });
  it("alternateLinks in the routing's use is an error (header code would ship to the client)", () => {
    expect(() =>
      checkUse({}, [alternateLinks({ origin: "https://a.test" })], "@comvi/next", "routing"),
    ).toThrow(expect.objectContaining({ code: "use_place" }));
    expect(() =>
      checkUse({}, [alternateLinks({ origin: "https://a.test" })], "@comvi/next", "middleware"),
    ).not.toThrow();
  });
  it("a look-alike plugin is not one: only the built-in values", () => {
    const fake = { name: "domains", setup: () => ({}) } as unknown as RoutingPlugin;
    expect(() => checkUse({}, [fake], "@comvi/next")).toThrow(
      expect.objectContaining({ code: "invalid_value" }),
    );
  });
});

describe("alternateLinks: the origin is configured, never reflected (S5)", () => {
  it("without domains: origin is required, an origin only (scheme, host, port)", () => {
    expect(() => checkUse({}, [alternateLinks()], "@comvi/next", "middleware")).toThrow(
      expect.objectContaining({ code: "link_origin" }),
    );
    for (const origin of ["a.test", "https://a.test/x", "ftp://a.test", "https://a.test:443"])
      expect(
        () => checkUse({}, [alternateLinks({ origin })], "@comvi/next", "middleware"),
        origin,
      ).toThrow(expect.objectContaining({ code: "link_origin" }));
    expect(() =>
      checkUse(
        {},
        [alternateLinks({ origin: "http://localhost:3000" })],
        "@comvi/next",
        "middleware",
      ),
    ).not.toThrow();
  });
  it("with domains: origin is an error (each URL is on its domain)", () => {
    expect(() =>
      checkUse(
        { domains: DOMAINS, locales: LOCALES },
        [domains, alternateLinks({ origin: "https://a.test" })],
        "@comvi/next",
        "middleware",
      ),
    ).toThrow(expect.objectContaining({ code: "link_origin" }));
    expect(() =>
      checkUse(
        { domains: DOMAINS, locales: LOCALES },
        [domains, alternateLinks()],
        "@comvi/next",
        "middleware",
      ),
    ).not.toThrow();
  });
  it("the header is on the configured origin whatever Host and X-Forwarded-Host say", () => {
    const c = compilePathnames({ "/about": { de: "/ueber" } }, false);
    const p = routingPlugins(
      [alternateLinks({ origin: "https://shop.test" })],
      { ...R, trustForwardedHost: true },
      c,
    );
    const req = request({ host: "evil.test", "x-forwarded-host": "evil2.test" });
    const link = p.continued(req, p.scope(req), {
      locale: "en",
      ref: { key: "/about", captures: {} },
      path: "/about",
    }).Link!;
    expect(link).toContain("<https://shop.test/de/ueber>");
    expect(link).not.toContain("evil");
  });
  it("without an origin and without domains (unchecked in production): no header", () => {
    const p = routingPlugins([alternateLinks()], R, undefined);
    expect(p.continued(request({ host: "a.test" }), {}, { locale: "en", path: "/x" })).toEqual({});
  });
});

describe("routingDest: URL producers reach the domains behaviour only through the plugin (S3)", () => {
  it("a routing without the plugin has no destination; with it, the host's", () => {
    expect(routingDest({ ...R }, "a.test", "https:")).toBeUndefined();
    const destOf = routingDest({ ...R, domains: DOMAINS, use: [domains] }, "a.test", "https:")!;
    const c = compilePathnames({ "/about": {} }, false)!;
    const ref = { key: "/about", captures: {} };
    expect(pageUrl(c, R, ref, "de", { dest: destOf("de", 0) })).toBe("/de/about");
    expect(pageUrl(c, R, ref, "fr", { dest: destOf("fr", 0) })).toBe("https://c.test/about");
    expect(pageUrl(c, R, ref, "de", { op: 2, dest: destOf("de", 2) })).toBe("https://b.test/about");
  });
});
