// @vitest-environment node
/**
 * The final review's fix round on `@comvi/next`'s middleware (review R, 02.12.2026), in the
 * Node environment (happy-dom's Headers drop `host`): one block per item, each seen red first.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { domains } from "../src/routing/domains";

describe("B8 (R2c S5): the routing's 404 and a page outside i18n get the request's domain token", () => {
  const config = {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    domains: [
      { domain: "example.com", defaultLocale: "en", locales: ["en", "fr", "de"] },
      { domain: "example.de", defaultLocale: "de", locales: ["de"] },
    ],
    use: [domains()],
    pathnames: { "/about": { fr: false }, "/admin": false },
  };
  const token = (url: string) => {
    const request = new NextRequest(url, {
      headers: {
        host: new URL(url).host,
        "sec-fetch-dest": "document",
        "x-comvi-domain": "evil.com",
      },
    });
    const response = createMiddleware(config as never)(request);
    return [
      response.headers.get("x-middleware-rewrite") &&
        new URL(response.headers.get("x-middleware-rewrite")!).pathname,
      response.headers.get("x-middleware-request-x-comvi-domain"),
    ];
  };
  it("a 404 (a page false in the locale)", () => {
    expect(token("https://example.com/fr/about")).toEqual(["/_not-found", "example.com"]);
  });
  it("a page outside i18n", () => {
    expect(token("https://example.de/admin")[1]).toBe("example.de");
  });
  it("an unknown host: the empty token", () => {
    expect(token("https://other.test/admin")[1]).toBe("");
  });
});

describe("owner 02.12: a hard document load of a switch URL keeps the cookie (the named limit for no-JS links)", () => {
  it("/uk/pro-nas with a de cookie: 200 in uk, no Set-Cookie", () => {
    const config = {
      locales: ["en", "de", "uk"],
      defaultLocale: "en",
      localePrefix: "always",
      pathnames: { "/about": { de: false, uk: "/pro-nas" } },
    };
    const request = new NextRequest("https://example.com/uk/pro-nas", {
      headers: { "sec-fetch-dest": "document", cookie: "comvi_locale=de" },
    });
    const response = createMiddleware(config as never)(request);
    expect(response.headers.get("x-comvi-locale")).toBe("uk");
    expect(response.cookies.get("comvi_locale")).toBeUndefined();
  });
});

describe("C5 (R1 D1-37): trustForwardedHost without domains is an error in Next too (the core's check)", () => {
  it("trust_without_domains", () => {
    let code: string | undefined;
    try {
      createMiddleware({ locales: ["en"], defaultLocale: "en", trustForwardedHost: true } as never);
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    expect(code).toBe("trust_without_domains");
  });
});

describe("never with a page false in one locale: one core code and sentence in both adapters", () => {
  it("Next refuses it with unprefixed_false; Nuxt's module the same sentence after its comvi. place", () => {
    let error: (Error & { code?: string }) | undefined;
    try {
      createMiddleware({
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "never",
        pathnames: { "/about": { de: false } },
      } as never);
    } catch (e) {
      error = e as Error & { code?: string };
    }
    expect(error?.code).toBe("unprefixed_false");
    expect(error?.message).toBe(
      '[@comvi/next] `pathnames["/about"]["de"]` cannot be `false` where locales share one unprefixed route table (`localePrefix: "never"`): one URL serves every locale there.',
    );
  });
});

describe("C7 (R2c mutation survivors)", () => {
  const MAP = {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "always",
    pathnames: { "/about": { de: "/ueber-uns" } },
  };
  const hit = (path: string) =>
    createMiddleware(MAP as never)(
      new NextRequest(`https://example.com${path}`, { headers: { "sec-fetch-dest": "document" } }),
    );
  const pathOf = (url: string | null) => (url ? new URL(url).pathname : null);
  it("M16: a mapped page's redirect and rewrite keep the request's trailing slash as written", () => {
    expect(pathOf(hit("/de/about/").headers.get("location"))).toBe("/de/ueber-uns/");
    expect(pathOf(hit("/de/ueber-uns/").headers.get("x-middleware-rewrite"))).toBe("/de/about/");
    expect(pathOf(hit("/de/about").headers.get("location"))).toBe("/de/ueber-uns");
  });
});

describe("R3 survivors n23/n28: the routing's 404 rewrite", () => {
  const config = {
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: { "/about": { de: false } },
  };
  const notFound = (basePath?: string) => {
    const request = new NextRequest(`https://example.com${basePath ?? ""}/de/about`, {
      headers: { "sec-fetch-dest": "document" },
      ...(basePath ? { nextConfig: { basePath } } : {}),
    } as never);
    return createMiddleware(config as never)(request);
  };
  it("n23: forwards the locale it selected to the not-found page (request and response header)", () => {
    const r = notFound();
    expect(new URL(r.headers.get("x-middleware-rewrite")!).pathname).toBe("/_not-found");
    expect(r.headers.get("x-middleware-request-x-comvi-locale")).toBe("de");
    expect(r.headers.get("x-comvi-locale")).toBe("de");
  });
  it("n28: keeps the base path", () => {
    expect(new URL(notFound("/base").headers.get("x-middleware-rewrite")!).pathname).toBe(
      "/base/_not-found",
    );
  });
});

describe("a routing 404 the app's own detector can change is not publicly cacheable, prefixed or not", () => {
  const config = {
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: { "/about": { de: false } },
    detectLocale: (request: NextRequest) => request.headers.get("x-test-locale") ?? undefined,
  };
  const hit = (path: string, locale?: string) => {
    const request = new NextRequest(`https://example.com${path}`, {
      headers: {
        host: "example.com",
        "sec-fetch-dest": "document",
        ...(locale ? { "x-test-locale": locale } : {}),
      },
    });
    const response = createMiddleware(config as never)(request);
    const rewrite = response.headers.get("x-middleware-rewrite");
    return {
      notFound: !!rewrite && new URL(rewrite).pathname === "/_not-found",
      cache: response.headers.get("cache-control"),
    };
  };
  it("/en/about: a page for one visitor (detector en), a 404 for another (detector de)", () => {
    expect(hit("/en/about", "en").notFound).toBe(false);
    expect(hit("/en/about", "de")).toEqual({ notFound: true, cache: "private, no-store" });
  });
  it("without a detector a prefixed URL's 404 is the same for everyone: no Cache-Control set", () => {
    const request = new NextRequest("https://example.com/de/about", {
      headers: { host: "example.com", "sec-fetch-dest": "document" },
    });
    const { detectLocale: _, ...plain } = config;
    const response = createMiddleware(plain as never)(request);
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/_not-found");
    expect(response.headers.get("cache-control")).toBeNull();
  });
});
