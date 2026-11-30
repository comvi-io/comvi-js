import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { LocaleDetectionSource } from "../src/middleware/types";

const RECOMMENDED_MATCHER =
  "/((?!api|_next|_vercel|.*\\.(?:avif|bmp|css|csv|eot|gif|ico|jpeg|jpg|js|json|map|mjs|mp3|mp4|otf|pdf|png|svg|txt|ttf|wav|webm|webmanifest|webp|woff|woff2|xml|zip)$).*)";

describe("middleware locale prefix handling", () => {
  const middleware = createMiddleware({
    locales: ["en", "fr"],
    defaultLocale: "en",
    localePrefix: "as-needed",
  });

  it("removes default locale prefix in as-needed mode", () => {
    const request = new NextRequest("https://example.com/en/about");
    const response = middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://example.com/about");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("adds non-default locale prefix based on Accept-Language", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://example.com/fr/about");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("adds non-default locale prefix for root path without trailing slash", () => {
    const request = new NextRequest("https://example.com/", {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/fr");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("rewrites to default locale when none detected", () => {
    const request = new NextRequest("https://example.com/about");
    const response = middleware(request);

    // Accepted property (owner, 24.11): no preference → the default locale, no redirect.
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBe(null);
    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
    expect(response.headers.get("x-middleware-request-x-comvi-locale")).toBe("en");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("removes locale prefix in never mode", () => {
    const neverMiddleware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "never",
    });
    const request = new NextRequest("https://example.com/fr/about");
    const response = neverMiddleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/about");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("always adds locale prefix when missing", () => {
    const alwaysMiddleware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "always",
    });
    const request = new NextRequest("https://example.com/about");
    const response = alwaysMiddleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/en/about");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("always mode redirects root path without trailing slash", () => {
    const alwaysMiddleware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "always",
    });
    const request = new NextRequest("https://example.com/");
    const response = alwaysMiddleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/en");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });
});

describe("middleware locale detection priority", () => {
  // The middleware closure is immutable, so one instance serves every case
  // that does not need its own configuration.
  const middleware = createMiddleware({
    locales: ["en", "fr"],
    defaultLocale: "en",
    localePrefix: "as-needed",
  });

  it("cookie locale takes priority over Accept-Language", () => {
    const trilingual = createMiddleware({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    });

    // Setting a cookie via headers does not work in happy-dom (forbidden
    // header) — it has to go through NextRequest.cookies.set().
    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr;q=1.0,en;q=0.5",
      },
    });
    request.cookies.set("comvi_locale", "de");
    const response = trilingual(request);

    // The cookie wins over Accept-Language.
    expect(response.headers.get("x-comvi-locale")).toBe("de");
    expect(response.headers.get("location")).toBe("https://example.com/de/about");
  });

  it("a cookie alone redirects the default locale's unprefixed URL to its prefix", () => {
    const request = new NextRequest("https://example.com/about");
    request.cookies.set("comvi_locale", "fr");
    const response = middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://example.com/fr/about");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("falls back to default locale for unsupported Accept-Language", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "ja-JP,ja;q=0.9,zh;q=0.8",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("en");
    // The default locale in as-needed mode rewrites rather than redirecting.
    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
  });

  it("ignores locales with q=0 in Accept-Language", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr;q=0,en;q=0.8",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("en");
    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
  });

  it("supports custom header detection when configured in order", () => {
    const headerFirst = createMiddleware({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeDetection: {
        order: ["header", "accept-language"],
        headerName: "x-user-locale",
      },
    });

    const request = new NextRequest("https://example.com/about", {
      headers: {
        "x-user-locale": "de",
        "accept-language": "fr;q=1.0,en;q=0.5",
      },
    });
    const response = headerFirst(request);

    expect(response.headers.get("x-comvi-locale")).toBe("de");
    expect(response.headers.get("location")).toBe("https://example.com/de/about");
  });

  it("skips locale handling for internal Next.js paths", () => {
    const request = new NextRequest("https://example.com/_next/static/chunk.js");
    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it.each([["/api"], ["/api/users"]])("skips locale handling for the API route %s", (pathname) => {
    const request = new NextRequest(`https://example.com${pathname}`, {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("a custom detectLocale outranks the cookie and Accept-Language", () => {
    const withDetector = createMiddleware({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      detectLocale: () => "de",
    });

    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr;q=1.0,en;q=0.5",
      },
    });
    request.cookies.set("comvi_locale", "fr");
    const response = withDetector(request);

    expect(response.headers.get("x-comvi-locale")).toBe("de");
    expect(response.headers.get("location")).toBe("https://example.com/de/about");
  });

  it.each([
    ["a cookie", (request: NextRequest) => request.cookies.set("comvi_locale", "zz")],
    ["a custom header", (request: NextRequest) => request.headers.set("x-user-locale", "zz")],
  ])("falls back to defaultLocale when %s names an unsupported locale", (_source, poison) => {
    const headerAware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeDetection: {
        order: ["cookie", "header"],
        headerName: "x-user-locale",
      },
    });

    const request = new NextRequest("https://example.com/about");
    poison(request);
    const response = headerAware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("en");
    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
  });

  it("does not skip routes that only start with /api prefix", () => {
    const request = new NextRequest("https://example.com/apix", {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/fr/apix");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("does not skip app routes that contain dots", () => {
    const request = new NextRequest("https://example.com/john.doe", {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/fr/john.doe");
    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("processes static-like paths when matcher allows them", () => {
    const request = new NextRequest("https://example.com/assets/app.js", {
      headers: {
        "accept-language": "fr",
      },
    });
    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
    expect(response.headers.get("location")).toBe("https://example.com/fr/assets/app.js");
  });
});

describe("middleware locale cookie persistence", () => {
  const middleware = createMiddleware({
    locales: ["en", "fr"],
    defaultLocale: "en",
    localePrefix: "as-needed",
  });

  it("writes the resolved locale to the response cookie with the persistence attributes", () => {
    // Built inside the test, not at describe scope: `cookieSecureConfig` and
    // `isDev` are read once when the closure is created, so a describe-scope
    // instance would freeze them before this test can make a claim about them.
    const freshMiddleware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    });
    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr",
      },
    });

    const response = freshMiddleware(request);

    expect(response.cookies.get("comvi_locale")).toMatchObject({
      value: "fr",
      path: "/",
      maxAge: 365 * 24 * 60 * 60,
      sameSite: "lax",
    });
    expect(response.cookies.get("comvi_locale")?.secure).toBe(true);
  });

  it("honours an explicit localeCookie secure: false", () => {
    const insecureCookie = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: { secure: false },
    });

    const request = new NextRequest("https://example.com/about", {
      headers: { "accept-language": "fr" },
    });

    const response = insecureCookie(request);

    expect(response.cookies.get("comvi_locale")?.secure).toBe(false);
  });

  it("skips the cookie write when the request cookie already carries the resolved locale", () => {
    const request = new NextRequest("https://example.com/fr/about");
    request.cookies.set("comvi_locale", "fr");

    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
    expect(response.cookies.get("comvi_locale")).toBeUndefined();
    // The URL already IS the internal path, so the request passes through
    // without a rewrite.
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("honours a custom cookie name from localeCookie", () => {
    const customCookie = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: "MY_LOCALE",
      localeDetection: { order: ["accept-language"] },
    });

    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr",
      },
    });

    const response = customCookie(request);

    expect(response.cookies.get("MY_LOCALE")?.value).toBe("fr");
    expect(response.cookies.get("comvi_locale")).toBeUndefined();
  });

  it("keeps next-intl's NEXT_LOCALE with localeCookie: { name: 'NEXT_LOCALE' }: reads it, writes it", () => {
    const nextIntl = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: { name: "NEXT_LOCALE" },
    });
    const stored = new NextRequest("https://example.com/");
    stored.cookies.set("NEXT_LOCALE", "fr");
    expect(nextIntl(stored).headers.get("location")).toBe("https://example.com/fr");

    const response = nextIntl(
      new NextRequest("https://example.com/about", { headers: { "accept-language": "fr" } }),
    );
    expect(response.cookies.get("NEXT_LOCALE")?.value).toBe("fr");
    expect(response.cookies.get("comvi_locale")).toBeUndefined();
  });

  it("drops the secure flag in development so localhost HTTP keeps the cookie", () => {
    // `isDev` is read once, when the middleware closure is built.
    vi.stubEnv("NODE_ENV", "development");
    const devMiddleware = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    });

    const request = new NextRequest("https://example.com/about", {
      headers: {
        "accept-language": "fr",
      },
    });

    const response = devMiddleware(request);

    expect(response.cookies.get("comvi_locale")?.secure).toBe(false);
  });
});

describe("middleware localized pathname mappings", () => {
  const middleware = createMiddleware({
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    pathnames: {
      "/about": {
        en: "/about-us",
        de: "/ueber-uns",
      },
    },
  });

  it("rewrites localized slugs to internal canonical routes", () => {
    const request = new NextRequest("https://example.com/de/ueber-uns");
    const response = middleware(request);

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about");
    expect(response.headers.get("x-comvi-locale")).toBe("de");
  });

  it("redirects canonical non-default routes to the localized public slug", () => {
    const request = new NextRequest("https://example.com/de/about");
    const response = middleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/de/ueber-uns");
    expect(response.headers.get("x-comvi-locale")).toBe("de");
  });

  it("rewrites default-locale localized slugs without a prefix", () => {
    const request = new NextRequest("https://example.com/about-us");
    const response = middleware(request);

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("redirects the default-locale canonical route to the localized public slug", () => {
    const request = new NextRequest("https://example.com/about");
    const response = middleware(request);

    expect(response.headers.get("location")).toBe("https://example.com/about-us");
    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("supports localized slugs in always mode", () => {
    const alwaysMiddleware = createMiddleware({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "always",
      pathnames: {
        "/about": {
          en: "/about-us",
          de: "/ueber-uns",
        },
      },
    });

    const request = new NextRequest("https://example.com/de/ueber-uns");
    const response = alwaysMiddleware(request);

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about");
    expect(response.headers.get("x-comvi-locale")).toBe("de");
  });

  it("supports localized slugs in never mode", () => {
    const neverMiddleware = createMiddleware({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "never",
      pathnames: {
        "/about": {
          en: "/about-us",
          de: "/ueber-uns",
        },
      },
      localeDetection: {
        order: ["cookie"],
      },
    });

    const request = new NextRequest("https://example.com/ueber-uns");
    request.cookies.set("comvi_locale", "de");

    const response = neverMiddleware(request);

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about");
    expect(response.headers.get("x-comvi-locale")).toBe("de");
  });

  /**
   * Next's own normalization redirects these before middleware runs in the
   * default configuration, so the whole class is masked there; it stops being
   * masked under `trailingSlash: true` or `skipTrailingSlashRedirect: true`,
   * and then the middleware's answer is terminal. It used to serve every
   * trailing-slash URL at the PUBLIC slug with no rewrite (a 404 in a
   * `pathnames` app) and to prefix a `//` path twice.
   */
  describe("cosmetic slashes", () => {
    it("rewrites a trailing-slash localized slug to the internal route, slash kept", () => {
      const response = middleware(new NextRequest("https://example.com/de/ueber-uns/"));

      // 0.4.1 redirected to `/de/ueber-uns` instead, collapsing the slash;
      // 0.5 preserves it and leaves the slash policy to Next's own config.
      expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about/");
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-comvi-locale")).toBe("de");
    });

    it("redirects a trailing-slash canonical route to the localized public slug", () => {
      const response = middleware(new NextRequest("https://example.com/de/about/"));

      expect(response.headers.get("location")).toBe("https://example.com/de/ueber-uns/");
    });

    it("does not redirect the localized root to itself", () => {
      // `/de/`'s public path is `/de`, but `nextUrl.clone()` re-serializes it
      // with the request's trailing slash, so a literal comparison produced a
      // 307 to the same URL — an infinite redirect.
      const response = middleware(new NextRequest("https://example.com/de/"));

      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-comvi-locale")).toBe("de");
    });

    it("terminates when a pathnames key ends in a slash", () => {
      const slashKey = createMiddleware({
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "always",
        pathnames: { "/about/": { en: "/about", de: "/ueber-uns" } },
      });
      // Before: 307 to /de/about// and then to itself, forever.
      const first = slashKey(new NextRequest("https://example.com/de/about/"));
      // nextUrl.clone() re-serializes with the request's trailing slash.
      expect(first.headers.get("location")).toBe("https://example.com/de/ueber-uns/");
      const second = slashKey(new NextRequest("https://example.com/de/ueber-uns"));
      expect(second.headers.get("location")).toBeNull();
      expect(second.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about");
      const third = slashKey(new NextRequest("https://example.com/de/ueber-uns/"));
      expect(third.headers.get("location")).toBeNull();
      expect(third.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about/");
    });

    it("keeps the reverse mapping when a pathnames value ends in a slash", () => {
      const slashValue = createMiddleware({
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "always",
        pathnames: { "/about": { en: "/about/", de: "/ueber-uns/" } },
      });
      const response = slashValue(new NextRequest("https://example.com/de/ueber-uns/"));
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/de/about/");
    });

    it("collapses duplicate slashes instead of prefixing the locale twice", () => {
      expect(
        middleware(new NextRequest("https://example.com//de/about")).headers.get("location"),
      ).toBe("https://example.com/de/ueber-uns");
      expect(
        middleware(new NextRequest("https://example.com/de//about")).headers.get("location"),
      ).toBe("https://example.com/de/ueber-uns");
    });
  });
});

describe("middleware matcher preset", () => {
  const matcherRegex = new RegExp(`^${RECOMMENDED_MATCHER}$`);

  it("matches dotted app routes", () => {
    expect(matcherRegex.test("/john.doe")).toBe(true);
  });

  it("excludes common static assets and internals", () => {
    expect(matcherRegex.test("/assets/app.js")).toBe(false);
    expect(matcherRegex.test("/api/users")).toBe(false);
    expect(matcherRegex.test("/_next/static/chunk.js")).toBe(false);
  });
});

describe("middleware detection sources", () => {
  const trilingual = (localeDetection?: { order?: LocaleDetectionSource[]; headerName?: string }) =>
    createMiddleware({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeDetection,
    });

  it("keeps a custom detector's locale even when the path carries another one", () => {
    const withDetector = createMiddleware({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      detectLocale: () => "de",
    });

    const response = withDetector(new NextRequest("https://example.com/fr/about"));

    expect(response.headers.get("x-comvi-locale")).toBe("de");
  });

  it("falls back to the default locale when the custom detector names an unsupported locale", () => {
    const withDetector = createMiddleware({
      locales: ["en", "fr"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      detectLocale: () => "zz",
    });

    const response = withDetector(new NextRequest("https://example.com/about"));

    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });

  it("moves past a cookie naming an unsupported locale to the next source", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: { "accept-language": "fr" },
    });
    request.cookies.set("comvi_locale", "zz");

    const response = trilingual()(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("moves past a custom header naming an unsupported locale to the next source", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: { "x-user-locale": "zz", "accept-language": "fr" },
    });

    const response = trilingual({
      order: ["header", "accept-language"],
      headerName: "x-user-locale",
    })(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("skips the header source when no header name is configured", () => {
    const request = new NextRequest("https://example.com/about", {
      headers: { "x-user-locale": "de", "accept-language": "fr" },
    });

    const response = trilingual({ order: ["header", "accept-language"] })(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("detects nothing from an unrecognized source and keeps going", () => {
    const order = ["bogus", "accept-language"] as unknown as LocaleDetectionSource[];
    const request = new NextRequest("https://example.com/about", {
      headers: { "accept-language": "fr" },
    });

    const response = trilingual({ order })(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
  });

  it("falls back to the default locale when the only source is unrecognized", () => {
    const order = ["bogus"] as unknown as LocaleDetectionSource[];
    const request = new NextRequest("https://example.com/about", {
      headers: { "accept-language": "fr" },
    });

    const response = trilingual({ order })(request);

    expect(response.headers.get("x-comvi-locale")).toBe("en");
  });
});

describe("middleware Accept-Language parsing", () => {
  const resolvedLocale = (
    acceptLanguage: string,
    locales: string[] = ["en", "fr"],
    defaultLocale = "en",
  ): string | null =>
    createMiddleware({ locales, defaultLocale, localePrefix: "as-needed" })(
      new NextRequest("https://example.com/about", {
        headers: { "accept-language": acceptLanguage },
      }),
    ).headers.get("x-comvi-locale");

  it("picks the highest-quality language when it is listed last", () => {
    expect(resolvedLocale("en;q=0.5,fr;q=1.0")).toBe("fr");
  });

  it("picks the highest-quality language when it is listed first", () => {
    expect(resolvedLocale("fr;q=1.0,en;q=0.5")).toBe("fr");
  });

  it("treats a language with no explicit quality as the most preferred", () => {
    expect(resolvedLocale("fr,en;q=0.9")).toBe("fr");
  });

  it("ignores a language explicitly refused with q=0", () => {
    expect(resolvedLocale("fr;q=0")).toBe("en");
  });

  it("treats a quality parameter with no value as the most preferred", () => {
    expect(resolvedLocale("fr;q,en;q=0.9")).toBe("fr");
  });

  it("ignores an unparsable quality and treats the entry as most preferred", () => {
    expect(resolvedLocale("fr;q=nonsense,en;q=0.9")).toBe("fr");
  });

  it("tolerates the whitespace browsers put after the entry separator", () => {
    expect(resolvedLocale("en;q=0.5, fr;q=1.0")).toBe("fr");
  });

  it("tolerates whitespace before the quality separator", () => {
    expect(resolvedLocale("fr ;q=1.0")).toBe("fr");
  });

  it("prefers an exactly matching regional locale over its base language", () => {
    expect(resolvedLocale("en-GB", ["en", "en-GB"])).toBe("en-GB");
  });

  it("matches case-insensitively", () => {
    expect(resolvedLocale("FR", ["en", "fr"])).toBe("fr");
  });

  it("falls back to the base language when the requested region is not configured", () => {
    expect(resolvedLocale("fr-CA", ["de", "fr"], "de")).toBe("fr");
  });

  it("falls back to a configured regional variant when the base language is requested", () => {
    expect(resolvedLocale("en", ["en-US", "fr"], "fr")).toBe("en-US");
  });

  it("keeps looking when the most preferred language matches nothing", () => {
    expect(resolvedLocale("ja,fr;q=0.9")).toBe("fr");
  });

  it("does not match a different language that merely starts with the same letters", () => {
    // "fi" (Finnish) must not resolve to "fil" (Filipino).
    expect(resolvedLocale("fi", ["fil", "en"], "en")).toBe("en");
  });
});

describe("middleware internal pathname", () => {
  const middleware = createMiddleware({
    locales: ["en", "fr"],
    defaultLocale: "en",
    localePrefix: "as-needed",
  });

  it("prefixes only non-default locales when no localePrefix is configured", () => {
    const defaulted = createMiddleware({ locales: ["en", "fr"], defaultLocale: "en" });

    const nonDefault = defaulted(
      new NextRequest("https://example.com/about", { headers: { "accept-language": "fr" } }),
    );
    const isDefault = defaulted(
      new NextRequest("https://example.com/about", { headers: { "accept-language": "en" } }),
    );

    expect(nonDefault.headers.get("location")).toBe("https://example.com/fr/about");
    expect(isDefault.headers.get("location")).toBeNull();
    expect(isDefault.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
  });

  it("passes the localized root through without a rewrite or redirect", () => {
    const response = middleware(new NextRequest("https://example.com/fr"));

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
  });

  it("rewrites the root path to the bare locale segment", () => {
    const request = new NextRequest("https://example.com/", {
      headers: { "accept-language": "en" },
    });

    const response = middleware(request);

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en");
  });
});

describe("middleware: localeCookie and localeDetection, the shared vocabulary", () => {
  const base = { locales: ["en", "fr", "de"], defaultLocale: "en" } as const;

  it("reads the locale from the query parameter when queryParam is set", () => {
    const middleware = createMiddleware({ ...base, localeDetection: { queryParam: "lang" } });
    const request = new NextRequest("https://example.com/?lang=fr");
    request.cookies.set("comvi_locale", "de");

    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
    expect(response.headers.get("location")).toBe("https://example.com/fr?lang=fr");
  });

  it("ignores a query value outside locales and falls through to the cookie", () => {
    const middleware = createMiddleware({ ...base, localeDetection: { queryParam: "lang" } });
    const request = new NextRequest("https://example.com/?lang=zz");
    request.cookies.set("comvi_locale", "de");

    expect(middleware(request).headers.get("x-comvi-locale")).toBe("de");
  });

  it("does not read the query without queryParam", () => {
    const middleware = createMiddleware(base);
    const request = new NextRequest("https://example.com/?lang=fr");

    expect(middleware(request).headers.get("x-comvi-locale")).toBe("en");
  });

  it("localeCookie: false neither writes nor reads a cookie", () => {
    const middleware = createMiddleware({ ...base, localeCookie: false });
    const request = new NextRequest("https://example.com/", {
      headers: { "accept-language": "fr" },
    });
    request.cookies.set("comvi_locale", "de");

    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("fr");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("localeDetection: false leaves the path and defaultLocale only", () => {
    const middleware = createMiddleware({ ...base, localeDetection: false });
    const request = new NextRequest("https://example.com/?lang=fr", {
      headers: { "accept-language": "fr" },
    });
    request.cookies.set("comvi_locale", "de");

    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("en");
    expect(
      middleware(new NextRequest("https://example.com/de/about")).headers.get("x-comvi-locale"),
    ).toBe("de");
  });

  it("writes the cookie with every attribute of the localeCookie object", () => {
    const middleware = createMiddleware({
      ...base,
      localeCookie: {
        name: "LANG",
        maxAge: 600,
        sameSite: "strict",
        domain: ".example.com",
        secure: false,
      },
    });

    const response = middleware(new NextRequest("https://example.com/fr/about"));

    expect(response.cookies.get("LANG")).toMatchObject({
      value: "fr",
      path: "/",
      maxAge: 600,
      sameSite: "strict",
      domain: ".example.com",
      secure: false,
    });
    expect(response.cookies.get("comvi_locale")).toBeUndefined();
  });

  it("reads and writes the cookie a localeCookie string names", () => {
    const middleware = createMiddleware({ ...base, localeCookie: "LANG" });
    const request = new NextRequest("https://example.com/");
    request.cookies.set("LANG", "de");

    const response = middleware(request);

    expect(response.headers.get("x-comvi-locale")).toBe("de");
    expect(response.headers.get("location")).toBe("https://example.com/de");
  });
});

/**
 * `localePrefix: "never"` with `pathnames` (owner's decision P2, 24.11.2026):
 * a localized slug that belongs to exactly one locale, and is not the key of a
 * page, names that locale. It takes the place just before `accept-language` in
 * `localeDetection.order` (the end when `accept-language` is absent), so
 * `detectLocale`, a prefix in the path, `query`, cookie and `header` stay
 * stronger. Row labels follow the table in
 * `.omc/plans/b19-never-pathnames-brief-2026-11-24.md` §2.
 */
describe("never + pathnames: an unambiguous localized slug names its locale", () => {
  type Client = { cookie?: string; al?: string; dest?: string };
  type Answer = {
    status: number;
    location: string | null;
    rewrite: string | null;
    locale: string | null;
    cookie: string | undefined;
  };

  const never = (
    locales: string[],
    pathnames: Record<string, Record<string, string>>,
    extra: Partial<Parameters<typeof createMiddleware>[0]> = {},
  ) =>
    createMiddleware({ locales, defaultLocale: "en", localePrefix: "never", pathnames, ...extra });

  const hit = (
    middleware: ReturnType<typeof createMiddleware>,
    path: string,
    { cookie, al, dest }: Client = {},
  ): Answer => {
    const headers: Record<string, string> = {};
    if (al) headers["accept-language"] = al;
    if (dest) headers["sec-fetch-dest"] = dest;
    const request = new NextRequest(`https://example.com${path}`, { headers });
    if (cookie) request.cookies.set("comvi_locale", cookie);
    const response = middleware(request);
    const strip = (url: string | null) => (url ? url.replace("https://example.com", "") : url);
    return {
      status: response.status,
      location: strip(response.headers.get("location")),
      rewrite: strip(response.headers.get("x-middleware-rewrite")),
      locale: response.headers.get("x-comvi-locale"),
      cookie: response.cookies.get("comvi_locale")?.value,
    };
  };

  const ok = (locale: string, rewrite: string, cookie?: string) => ({
    status: 200,
    location: null,
    rewrite,
    locale,
    cookie,
  });
  const to = (location: string, locale: string, cookie?: string) => ({
    status: 307,
    location,
    rewrite: null,
    locale,
    cookie,
  });

  const A = never(["en", "de"], { "/about": { de: "/ueber-uns" } });
  const B = never(["en", "de", "uk"], { "/about": { de: "/ueber-uns" } });
  const C = never(["en", "de", "nl"], { "/about": { de: "/info", nl: "/info" } });
  const D = never(["en", "de"], { "/about": { de: "/ueber-uns" }, "/team": { de: "/about" } });
  const E = never(["en", "de"], { "/about": { en: "/about-us", de: "/ueber-uns" } });

  describe("A: en, de; /about has a de slug", () => {
    it("A1 slug, no cookie and no Accept-Language: 200 de, cookie := de", () => {
      expect(hit(A, "/ueber-uns")).toStrictEqual(ok("de", "/de/about", "de"));
    });

    it("A2 slug, cookie de: 200 de (as today)", () => {
      expect(hit(A, "/ueber-uns", { cookie: "de" })).toStrictEqual(ok("de", "/de/about"));
    });

    it("A3 slug, cookie en (also with Accept-Language de): the cookie wins, -> /about (en)", () => {
      expect(hit(A, "/ueber-uns", { cookie: "en" })).toStrictEqual(to("/about", "en"));
      expect(hit(A, "/ueber-uns", { cookie: "en", al: "de" })).toStrictEqual(to("/about", "en"));
    });

    it("A4 slug, Accept-Language en only: the slug comes before it, 200 de, cookie := de", () => {
      expect(hit(A, "/ueber-uns", { al: "en" })).toStrictEqual(ok("de", "/de/about", "de"));
    });

    it("A5 slug, cookie en, Sec-Fetch-Dest empty: -> /about (en), no cookie written", () => {
      expect(hit(A, "/ueber-uns", { cookie: "en", dest: "empty" })).toStrictEqual(
        to("/about", "en"),
      );
    });

    it("A6 the key /about stays outside the rule (as today)", () => {
      expect(hit(A, "/about")).toStrictEqual(ok("en", "/en/about", "en"));
      expect(hit(A, "/about", { cookie: "en" })).toStrictEqual(ok("en", "/en/about"));
      expect(hit(A, "/about", { cookie: "de" })).toStrictEqual(to("/ueber-uns", "de"));
      expect(hit(A, "/about", { al: "de" })).toStrictEqual(to("/ueber-uns", "de", "de"));
    });

    it("A7 a path without a slug (as today)", () => {
      expect(hit(A, "/contact")).toStrictEqual(ok("en", "/en/contact", "en"));
      expect(hit(A, "/contact", { cookie: "de" })).toStrictEqual(ok("de", "/de/contact"));
      expect(hit(A, "/contact", { al: "de" })).toStrictEqual(ok("de", "/de/contact", "de"));
    });

    it("A8 trailing slash and query string, no preference: 200 de", () => {
      expect(hit(A, "/ueber-uns/")).toStrictEqual(ok("de", "/de/about/", "de"));
      expect(hit(A, "/ueber-uns?x=1")).toStrictEqual(ok("de", "/de/about?x=1", "de"));
    });

    it("A9 the prefixed switch URL still wins over a cookie: /de/about -> /ueber-uns, cookie := de", () => {
      expect(hit(A, "/de/about", { cookie: "en" })).toStrictEqual(to("/ueber-uns", "de", "de"));
    });
  });

  it("A + localeDetection: false: the slug still decides, 200 de for any client", () => {
    const off = never(["en", "de"], { "/about": { de: "/ueber-uns" } }, { localeDetection: false });
    for (const client of [{}, { cookie: "en" }, { al: "en" }, { cookie: "en", al: "en" }]) {
      const answer = hit(off, "/ueber-uns", client);
      expect(answer.status).toBe(200);
      expect(answer.rewrite).toBe("/de/about");
      expect(answer.locale).toBe("de");
    }
  });

  describe("B: en, de, uk; only de has a slug", () => {
    it("B1 the key /about for a locale without its own slug (as today)", () => {
      expect(hit(B, "/about", { cookie: "uk" })).toStrictEqual(ok("uk", "/uk/about"));
      expect(hit(B, "/about", { al: "uk" })).toStrictEqual(ok("uk", "/uk/about", "uk"));
    });

    it("B2 slug, cookie uk: the cookie wins, -> /about (uk)", () => {
      expect(hit(B, "/ueber-uns", { cookie: "uk" })).toStrictEqual(to("/about", "uk"));
    });

    it("B3 slug, Accept-Language uk only: 200 de, cookie := de", () => {
      expect(hit(B, "/ueber-uns", { al: "uk" })).toStrictEqual(ok("de", "/de/about", "de"));
    });
  });

  it("C: a slug shared by two locales names neither (as today)", () => {
    expect(hit(C, "/info")).toStrictEqual(to("/about", "en", "en"));
    expect(hit(C, "/info", { cookie: "en" })).toStrictEqual(to("/about", "en"));
    expect(hit(C, "/info", { cookie: "nl" })).toStrictEqual(ok("nl", "/nl/about"));
    expect(hit(C, "/info", { al: "nl" })).toStrictEqual(ok("nl", "/nl/about", "nl"));
  });

  it("D: a slug equal to another page's key names no locale (as today)", () => {
    expect(hit(D, "/about")).toStrictEqual(ok("en", "/en/about", "en"));
    expect(hit(D, "/about", { cookie: "de" })).toStrictEqual(to("/ueber-uns", "de"));
  });

  describe("E: the default locale has its own slug", () => {
    it("E1 the en slug, cookie de: the cookie wins, -> /ueber-uns (de)", () => {
      expect(hit(E, "/about-us", { cookie: "de" })).toStrictEqual(to("/ueber-uns", "de"));
    });

    it("E2 the en slug, Accept-Language de only: 200 en, cookie := en", () => {
      expect(hit(E, "/about-us", { al: "de" })).toStrictEqual(ok("en", "/en/about", "en"));
    });
  });

  describe("only the sources after the slug's place are weaker", () => {
    const pathnames = { "/about": { de: "/ueber-uns" } };

    it("detectLocale, query and header stay stronger than the slug", () => {
      const custom = never(["en", "de"], pathnames, { detectLocale: () => "en" });
      expect(hit(custom, "/ueber-uns")).toStrictEqual(to("/about", "en", "en"));

      const query = never(["en", "de"], pathnames, { localeDetection: { queryParam: "lang" } });
      expect(hit(query, "/ueber-uns?lang=en")).toStrictEqual(to("/about?lang=en", "en", "en"));

      const header = never(["en", "de"], pathnames, {
        localeDetection: { order: ["header", "accept-language"], headerName: "x-user-locale" },
      });
      const request = new NextRequest("https://example.com/ueber-uns", {
        headers: { "x-user-locale": "en" },
      });
      expect(header(request).headers.get("location")).toBe("https://example.com/about");
    });

    it("with accept-language before cookie in the order, the slug inherits that place", () => {
      const alFirst = never(["en", "de"], pathnames, {
        localeDetection: { order: ["accept-language", "cookie"] },
      });
      expect(hit(alFirst, "/ueber-uns", { cookie: "en" })).toStrictEqual(
        ok("de", "/de/about", "de"),
      );
    });

    it("without accept-language in the order, the slug comes last, after the cookie", () => {
      const cookieOnly = never(["en", "de"], pathnames, { localeDetection: { order: ["cookie"] } });
      expect(hit(cookieOnly, "/ueber-uns", { al: "en" })).toStrictEqual(
        ok("de", "/de/about", "de"),
      );
      expect(hit(cookieOnly, "/ueber-uns", { cookie: "en" })).toStrictEqual(to("/about", "en"));
    });
  });

  it("the canonical getAlternates returns for a slugged locale answers 200 in that locale to a client with no preference", async () => {
    const { getAlternates, defineRouting } = await import("../src/routing");
    const routing = defineRouting({
      locales: ["en", "uk", "de"],
      defaultLocale: "en",
      localePrefix: "never",
      pathnames: { "/about": { uk: "/pro-nas", de: "/ueber-uns" } },
    });
    const middleware = createMiddleware(routing);
    for (const locale of ["uk", "de"]) {
      const { canonical } = getAlternates(routing, { locale, href: "/about" });
      expect(hit(middleware, canonical)).toStrictEqual(ok(locale, `/${locale}/about`, locale));
    }
  });

  it("redirect chains end, and no chain is longer than two steps", () => {
    const configs = [A, B, C, D, E];
    const paths = [
      "/",
      "/about",
      "/about-us",
      "/ueber-uns",
      "/info",
      "/team",
      "/contact",
      "/de/about",
    ];
    const values = [undefined, "en", "de", "uk", "nl"];
    let longest = 0;
    for (const middleware of configs) {
      for (const start of paths) {
        for (const cookie of values) {
          for (const al of values) {
            for (const dest of [undefined, "document", "empty"]) {
              let path = start;
              let jar = cookie;
              let steps = 0;
              for (;;) {
                const answer = hit(middleware, path, { cookie: jar, al, dest });
                if (answer.cookie) jar = answer.cookie;
                if (answer.status !== 307) break;
                steps += 1;
                expect(steps, `${start} cookie=${cookie} al=${al}`).toBeLessThanOrEqual(2);
                path = answer.location!;
              }
              longest = Math.max(longest, steps);
            }
          }
        }
      }
    }
    expect(longest).toBeLessThanOrEqual(2);
  });
});
