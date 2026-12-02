// @vitest-environment node
/**
 * Routing contract 5.4 in `@comvi/next`'s middleware (lot D1-Next C): `domains` is data in
 * `defineRouting`, its behaviour the `domains` plugin in the routing's `use`. The host is
 * `Host` (`X-Forwarded-Host` only with `trustForwardedHost`), compared without case, port
 * included; an unknown host is as without domains. Detection chooses among the domain's
 * locales; a locale another domain serves is ONE 307 there, prefixed, without a cookie, the
 * page's public path in the same response. No `Location` ever leaves the configured hosts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";

const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr", "uk"] },
];
const BASE = { locales: ["en", "de", "fr", "uk"], defaultLocale: "en" };
const D: MiddlewareConfig = { ...BASE, domains: DOMAINS, use: [domains()] };
const HOSTS = new Set(DOMAINS.map((d) => d.domain));

afterEach(() => vi.unstubAllEnvs());

function hit(
  config: MiddlewareConfig,
  path: string,
  host: string,
  {
    cookie,
    headers = {},
    basePath,
    url = `https://${host}`,
  }: { cookie?: string; headers?: Record<string, string>; basePath?: string; url?: string } = {},
) {
  const request = new NextRequest(`${url}${basePath ?? ""}${path}`, {
    headers: { host, "sec-fetch-dest": "document", ...headers },
    ...(basePath ? { nextConfig: { basePath } } : {}),
  } as never);
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const location = response.headers.get("location");
  return {
    status: response.status,
    location,
    url: location ? new URL(location) : null,
    rewrite: response.headers.get("x-middleware-rewrite"),
    locale: response.headers.get("x-comvi-locale"),
    origin: response.headers.get("x-middleware-request-x-comvi-domain"),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
    link: response.headers.get("link"),
  };
}

describe("5.4: configuration", () => {
  it("domains with use: [domains()] is accepted by defineRouting and createMiddleware", () => {
    expect(() => defineRouting({ ...BASE, domains: DOMAINS, use: [domains()] })).not.toThrow();
    expect(() => createMiddleware(D)).not.toThrow();
  });

  it("domains without the plugin is use_missing, in both", () => {
    expect(() => defineRouting({ ...BASE, domains: DOMAINS })).toThrow(
      expect.objectContaining({ code: "use_missing" }),
    );
    expect(() => createMiddleware({ ...BASE, domains: DOMAINS })).toThrow(
      expect.objectContaining({ code: "use_missing" }),
    );
  });

  it("use takes only the built-in plugins", () => {
    expect(() =>
      defineRouting({ ...BASE, use: [{ name: "domains", setup: () => ({}) }] as never }),
    ).toThrow(expect.objectContaining({ code: "invalid_value" }));
  });

  it.each([
    [[{ domain: "a.test", defaultLocale: "en" }], "invalid_type"],
    [[{ domain: "https://a.test", defaultLocale: "en", locales: ["en"] }], "domain_host"],
    [
      [
        { domain: "a.test", defaultLocale: "en", locales: ["en", "de", "fr", "uk"] },
        { domain: "A.test", defaultLocale: "de", locales: ["de"] },
      ],
      "domain_duplicate",
    ],
    [[{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }], "domain_missing"],
  ])("%j is %s", (list, code) => {
    expect(() => defineRouting({ ...BASE, domains: list as never, use: [domains()] })).toThrow(
      expect.objectContaining({ code }),
    );
  });

  it("false for a domain's default is domain_default_false; for another locale it works", () => {
    expect(() =>
      defineRouting({
        ...BASE,
        domains: DOMAINS,
        use: [domains()],
        pathnames: { "/x": { de: false } },
      }),
    ).toThrow(expect.objectContaining({ code: "domain_default_false" }));
    expect(() =>
      defineRouting({
        ...BASE,
        domains: DOMAINS,
        use: [domains()],
        pathnames: { "/x": { uk: false } },
      }),
    ).not.toThrow();
  });

  it('domains with next.config output: "export" is domain_static (a build error); without, fine', () => {
    vi.stubEnv("__NEXT_CONFIG_OUTPUT", "export");
    expect(() => defineRouting({ ...BASE, domains: DOMAINS, use: [domains()] })).toThrow(
      expect.objectContaining({
        code: "domain_static",
        message:
          '[@comvi/next] `domains` cannot be used with a static build, which has no server to read the request\'s host (next.config `output: "export"`): build for a server, or remove the domains.',
      }),
    );
    expect(() => defineRouting(BASE)).not.toThrow();
  });

  it("trustForwardedHost is createMiddleware's, a boolean", () => {
    expect(() => defineRouting({ ...BASE, trustForwardedHost: true } as never)).toThrow(
      expect.objectContaining({ code: "unknown_key" }),
    );
    expect(() => createMiddleware({ ...D, trustForwardedHost: "yes" as never })).toThrow(
      expect.objectContaining({ code: "invalid_value" }),
    );
  });
});

describe("5.4: the middleware", () => {
  it("/fr/about on b.test is ONE 307 to fr's home, prefixed, no cookie, no Link", () => {
    expect(hit(D, "/fr/about", "b.test", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "https://c.test:8080/fr/about",
      cookie: null,
      link: null,
    });
  });

  it("the cross-domain redirect is 307 whatever redirectStatusCode says, and keeps the query", () => {
    expect(hit({ ...D, redirectStatusCode: 308 }, "/fr/about?x=1", "b.test")).toMatchObject({
      status: 307,
      location: "https://c.test:8080/fr/about?x=1",
    });
  });

  it("the cross-domain redirect and the page's localized path come in one response", () => {
    const config = { ...D, pathnames: { "/about": { fr: "/a-propos" } } };
    expect(hit(config, "/fr/about", "a.test").location).toBe("https://c.test:8080/fr/a-propos");
  });

  it("the destination drops its default's prefix and writes the cookie (the second response)", () => {
    expect(hit(D, "/fr/about", "c.test:8080")).toMatchObject({
      status: 307,
      location: "https://c.test:8080/about",
      cookie: "fr",
    });
  });

  it("on / detection chooses among the domain's locales", () => {
    expect(hit(D, "/", "b.test", { cookie: "en" })).toMatchObject({ status: 200, locale: "de" });
    expect(hit(D, "/", "a.test", { headers: { "accept-language": "fr,de;q=0.5" } })).toMatchObject({
      status: 307,
      location: "https://a.test/de",
      locale: "de",
    });
  });

  it("step 4 on b.test is the domain's default", () => {
    expect(hit(D, "/about", "b.test")).toMatchObject({
      status: 200,
      locale: "de",
      rewrite: "https://b.test/de/about",
    });
  });

  it("the host is compared without case and with its port", () => {
    expect(hit(D, "/about", "B.TEST").locale).toBe("de");
    expect(hit(D, "/about", "c.test").locale).toBe("en");
    expect(hit(D, "/about", "c.test:8080").locale).toBe("fr");
  });

  it("an unknown host is as without domains", () => {
    expect(hit(D, "/fr/about", "x.test", { cookie: "fr" })).toMatchObject({
      status: 200,
      locale: "fr",
      location: null,
    });
  });

  it("X-Forwarded-Host is ignored without trustForwardedHost and its first value is the host with it", () => {
    const headers = { "x-forwarded-host": "b.test, a.test" };
    expect(hit(D, "/about", "a.test", { headers }).locale).toBe("en");
    expect(hit({ ...D, trustForwardedHost: true }, "/about", "a.test", { headers }).locale).toBe(
      "de",
    );
  });

  it("a detector answer the host does not serve is the host's default", () => {
    expect(hit({ ...D, detectLocale: () => "en" }, "/about", "b.test").locale).toBe("de");
    expect(hit({ ...D, detectLocale: () => "xx" }, "/about", "b.test").locale).toBe("de");
  });

  it("in development the redirect's protocol is http: as the server helpers' (one rule); the base path is kept", () => {
    vi.stubEnv("NODE_ENV", "development");
    const r = hit(D, "/fr/about", "b.test", { basePath: "/base", url: "http://b.test" });
    expect(r.location).toBe("http://c.test:8080/base/fr/about");
    // a development server over https (`next dev --experimental-https`): the same rule (named limit)
    expect(hit(D, "/fr/about", "b.test", { url: "https://b.test" }).location).toBe(
      "http://c.test:8080/fr/about",
    );
    vi.unstubAllEnvs();
    expect(hit(D, "/fr/about", "b.test", { url: "http://b.test" }).location).toBe(
      "https://c.test:8080/fr/about",
    );
  });

  it("the host reaches Server Components (x-comvi-domain) only as a configured domain", () => {
    expect(hit(D, "/about", "b.test").origin).toBe("b.test");
    expect(
      hit(D, "/about", "evil.test", { headers: { "x-comvi-domain": "https://evil.test" } }).origin,
    ).toBe("");
    // without domains the middleware names no domain (and drops a client's value)
    expect(
      hit(BASE, "/about", "b.test", { headers: { "x-comvi-domain": "a.test" } }).origin,
    ).toBeNull();
  });

  it.each([
    ["Host: evil.test", "evil.test", {}],
    ["a host with @", "a.test@evil.test", {}],
    ["a host with a path", "evil.test/a.test", {}],
    ["X-Forwarded-Host list, trusted", "c.test:8080", { "x-forwarded-host": "evil.test, a.test" }],
    ["X-Forwarded-Host, untrusted", "b.test", { "x-forwarded-host": "evil.test" }],
  ])(
    "hostile: %s never gives a Location on another host outside the configured ones",
    (_why, host, headers) => {
      let cross = 0;
      for (const trust of [false, true])
        for (const path of ["/", "/fr/about", "/de/x", "/uk", "/en/about", "/about"])
          for (const cookie of [undefined, "fr", "de"]) {
            // the server's own URL is `req.test`: a Location there is the request's own origin
            const r = hit({ ...D, trustForwardedHost: trust }, path, host, {
              headers,
              cookie,
              url: "https://req.test",
            });
            if (!r.url || r.url.host === "req.test") continue;
            cross++;
            expect(HOSTS.has(r.url.host), `${host} ${path}: ${r.location}`).toBe(true);
          }
      // the X-Forwarded-Host rows do redirect across hosts (to a configured one)
      if (host === "c.test:8080") expect(cross).toBeGreaterThan(0);
    },
  );
});

describe("5.4: the cookie rule reads the cookie locale at its destination", () => {
  // The same case as the browser's rule in `domains-cookie-rule.test.tsx`: `de` is b.test's
  // unprefixed default, so `/[section]/info` with section "en" has no `de` URL (`/en/info`
  // reads as the `en` prefix). Landing on its `fr` URL keeps the `de` cookie.
  it("a.test/fr/en/info with cookie de: no write", () => {
    const config: MiddlewareConfig = {
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      pathnames: { "/[section]/info": {} },
      domains: [
        { domain: "a.test", defaultLocale: "en", locales: ["en", "fr"] },
        { domain: "b.test", defaultLocale: "de", locales: ["de"] },
      ],
      use: [domains()],
    };
    const r = hit(config, "/fr/en/info", "a.test", { cookie: "de" });
    expect(r.location).toBeNull();
    expect(r.cookie).toBeNull();
  });
});
