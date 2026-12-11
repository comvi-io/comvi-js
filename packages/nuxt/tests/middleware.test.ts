import { describe, it, expect, beforeEach, vi } from "vitest";

import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import {
  resetMocks,
  setMockCookie,
  setMockRequestHeaders,
  setMockI18n,
  mockRuntimeConfig,
  getMockCookieOptions,
  getMockCookieWrites,
  setLocaleOptions,
  fakeInstance,
  deferredInstance,
  endNavigation,
} from "./mocks/nuxt-app";
import { setCustomResolveAcceptLanguage } from "./mocks/comvi-detection";
import { useCookie, useNuxtApp } from "#app";

const setServerMode = (value: boolean) => {
  vi.stubGlobal("__COMVI_TEST_SERVER__", value);
};

/** The locale of the app's instance after the run: what the page renders in. */
const rendered = () => ({
  get value() {
    return (useNuxtApp().$i18n as { locale: string }).locale;
  },
});

interface RouteStub {
  path: string;
  fullPath: string;
  query?: NuxtRouteLike["query"];
}

// `params` is what makes the stub a real route shape; the middleware never
// reads it.
/**
 * A navigation as Nuxt runs it: the module's first middleware, the i18n middleware, then the
 * navigation's end (the router's afterEach, in the browser).
 */
const runMiddleware = async (route: RouteStub) => {
  const to = { params: {}, ...route };
  start(to);
  const result = await middleware(to);
  // A redirect is not a commit: vue-router runs afterEach for the navigation that lands, and
  // for one a guard ended with a failure (4 aborted, 8 cancelled).
  if (result === undefined) endNavigation(undefined, to);
  else if (result === false) endNavigation({ type: 4 }, to);
  else if (result instanceof Error) endNavigation(result as never, to);
  return result;
};

describe("i18n middleware", () => {
  beforeEach(() => {
    resetMocks();
    setMockI18n(fakeInstance("en"));
    setServerMode(false);
  });

  it("respects cookie locale on root path and preserves query/hash", async () => {
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/",
      fullPath: "/?x=1#top",
    });

    expect(result).toEqual({ path: "/de?x=1#top", redirectCode: 307 });

    const localeState = rendered();
    expect(localeState.value).toBe("de");
  });

  it("treats non-root path with no prefix as default locale in as-needed mode, ignoring cookie", async () => {
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about?x=1#top",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("removes default locale prefix in as-needed mode", async () => {
    const result = await runMiddleware({
      path: "/en/about",
      fullPath: "/en/about",
    });

    expect(result).toEqual({ path: "/about", redirectCode: 307 });
  });

  it("adds locale prefix in always mode", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about?x=1",
    });

    expect(result).toEqual({ path: "/en/about?x=1", redirectCode: 307 });
  });

  it("removes locale prefix in never mode", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";

    const result = await runMiddleware({
      path: "/de/about",
      fullPath: "/de/about",
    });

    expect(result).toEqual({ path: "/about", redirectCode: 307 });
  });

  it("ignores cookies when useCookie is false", async () => {
    setLocaleOptions({ localeCookie: false });
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about",
    });

    expect(result).toBeUndefined();

    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("updates i18n instance locale during middleware run", async () => {
    const mockLocale = { value: "en" };
    const setLocale = vi.fn(async (lang: string) => {
      mockLocale.value = lang;
    });
    setMockI18n({
      get locale() {
        return mockLocale.value;
      },
      setLocale,
    });
    setMockCookie("comvi_locale", "de");

    await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(setLocale).toHaveBeenCalledWith("de");
    const localeState = rendered();
    expect(localeState.value).toBe("de");
  });

  it("skips internal app and api paths", async () => {
    const apiResult = await runMiddleware({
      path: "/api/health",
      fullPath: "/api/health",
    });
    const nuxtResult = await runMiddleware({
      path: "/_nuxt/app.js",
      fullPath: "/_nuxt/app.js",
    });

    expect(apiResult).toBeUndefined();
    expect(nuxtResult).toBeUndefined();
  });

  it("does not skip routes that only start with /api prefix", async () => {
    const result = await runMiddleware({
      path: "/de/apix",
      fullPath: "/de/apix",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("de");
  });

  it("does not skip dotted app routes", async () => {
    const result = await runMiddleware({
      path: "/de/john.doe",
      fullPath: "/de/john.doe",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("de");
  });

  it("redirects root to detected Accept-Language locale in as-needed mode", async () => {
    setServerMode(true);
    setLocaleOptions({ localeCookie: false });
    setMockRequestHeaders({
      "accept-language": "uk,en;q=0.8",
    });

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toEqual({ path: "/uk", redirectCode: 307 });
    const localeState = rendered();
    expect(localeState.value).toBe("uk");
  });

  it("does not redirect to a locale the Accept-Language header refuses with q=0", async () => {
    // The route middleware and the Nitro `useTranslation` share one resolver;
    // this is its half of the q=0 parity check (server-use-translation.test.ts
    // carries the other). A refused `uk` leaves nothing to match, so detection
    // yields the fallback and the root path is not redirected to `/uk`.
    setServerMode(true);
    setLocaleOptions({ localeCookie: false });
    setMockRequestHeaders({
      "accept-language": "uk;q=0",
    });

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("does not use Accept-Language for non-root paths in as-needed mode", async () => {
    setServerMode(true);
    setLocaleOptions({ localeCookie: false });
    setMockRequestHeaders({
      "accept-language": "uk,en;q=0.8",
    });

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("redirects the root path to the locale the cookie holds", async () => {
    setLocaleOptions();
    setMockCookie("comvi_locale", "uk");

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toEqual({ path: "/uk", redirectCode: 307 });
    const localeState = rendered();
    expect(localeState.value).toBe("uk");
  });

  it("redirects root to locale prefix in always mode", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toEqual({ path: "/en", redirectCode: 307 });
  });

  it("preserves locale-prefixed path in always mode", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";

    const result = await runMiddleware({
      path: "/de/about",
      fullPath: "/de/about",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("de");
  });

  it("skips exact /api path (not just /api/*)", async () => {
    const result = await runMiddleware({
      path: "/api",
      fullPath: "/api",
    });

    expect(result).toBeUndefined();
  });

  it("handles the cookie and detection both turned off", async () => {
    setLocaleOptions({ localeCookie: false, localeDetection: false });
    setMockCookie("comvi_locale", "uk");

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about",
    });

    expect(result).toBeUndefined();
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("does not update i18n when locale already matches", async () => {
    const setLocale = vi.fn(async () => {});
    setMockI18n({
      locale: "en",
      setLocale,
    });

    await runMiddleware({
      path: "/about",
      fullPath: "/about",
    });
    expect(setLocale).not.toHaveBeenCalled();
  });

  it("redirects non-default locale to prefixed path in as-needed mode for root", async () => {
    setMockCookie("comvi_locale", "uk");

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toEqual({ path: "/uk", redirectCode: 307 });
  });

  it("does not redirect in never mode when path has no prefix", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";

    const result = await runMiddleware({
      path: "/about",
      fullPath: "/about",
    });

    expect(result).toBeUndefined();
  });

  it("removes locale prefix from root path in never mode", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";

    const result = await runMiddleware({
      path: "/de",
      fullPath: "/de",
    });

    expect(result).toEqual({ path: "/", redirectCode: 307 });
  });

  it("handles setLocale failure gracefully without breaking navigation", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The core's contract: a refused switch resolves with the Error, the locale stays.
    const setLocale = vi.fn(async () => new Error("Network error"));
    setMockI18n({
      locale: "en",
      setLocale,
    });
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/",
      fullPath: "/",
    });

    expect(result).toBeUndefined();
    // Reported through the instance's `onError`: the middleware adds no console output.
    expect(warnSpy).not.toHaveBeenCalled();

    const localeState = rendered();
    expect(localeState.value).toBe("en");
    // Nothing changed on screen and `/` names no locale: the stored preference stays.
    const localeCookie = useCookie("comvi_locale");
    expect(localeCookie.value).toBe("de");
  });

  it("redirects away from locale-prefixed URLs when that locale failed to render", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The core's contract: a refused switch resolves with the Error, the locale stays.
    const setLocale = vi.fn(async () => new Error("Network error"));
    setMockI18n({
      locale: "en",
      setLocale,
    });

    const result = await runMiddleware({
      path: "/de/about",
      fullPath: "/de/about?x=1#top",
    });

    expect(result).toEqual({ path: "/about?x=1#top", redirectCode: 307 });
    // Reported through the instance's `onError`: the middleware adds no console output.
    expect(warnSpy).not.toHaveBeenCalled();
    const localeState = rendered();
    expect(localeState.value).toBe("en");
    // The page on screen stays en and the redirect lands on its unprefixed URL: nothing
    // to record.
    const localeCookie = useCookie("comvi_locale");
    expect(localeCookie.value).toBeUndefined();
  });

  it("handles trailing slashes in paths", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/about/",
      fullPath: "/about/",
    });

    expect(result).toEqual({ path: "/de/about/", redirectCode: 307 });
  });

  it("switching to default locale from non-default path strips the prefix without bouncing back via cookie", async () => {
    const mockLocale = { value: "de" };
    const setLocale = vi.fn(async (lang: string) => {
      mockLocale.value = lang;
    });
    setMockI18n({
      get locale() {
        return mockLocale.value;
      },
      setLocale,
    });
    setMockCookie("comvi_locale", "de");

    const result = await runMiddleware({
      path: "/plurals",
      fullPath: "/plurals",
    });

    expect(result).toBeUndefined();
    expect(setLocale).toHaveBeenCalledWith("en");
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("passive navigation to a path-implied default URL preserves the cookied preference", async () => {
    const mockLocale = { value: "de" };
    const setLocale = vi.fn(async (lang: string) => {
      mockLocale.value = lang;
    });
    setMockI18n({
      get locale() {
        return mockLocale.value;
      },
      setLocale,
    });
    setMockCookie("comvi_locale", "de");

    await runMiddleware({
      path: "/plurals",
      fullPath: "/plurals",
    });

    const localeCookie = useCookie("comvi_locale");
    expect(localeCookie.value).toBe("de");
    const localeState = rendered();
    expect(localeState.value).toBe("en");
  });

  it("does not restore cookie when the user already opted into the default locale before navigation", async () => {
    const mockLocale = { value: "en" };
    const setLocale = vi.fn(async (lang: string) => {
      mockLocale.value = lang;
    });
    setMockI18n({
      get locale() {
        return mockLocale.value;
      },
      setLocale,
    });
    setMockCookie("comvi_locale", "en");

    await runMiddleware({
      path: "/plurals",
      fullPath: "/plurals",
    });

    expect(setLocale).not.toHaveBeenCalled();
    const localeCookie = useCookie("comvi_locale");
    expect(localeCookie.value).toBe("en");
  });

  it("does not preserve cookie when path carries an explicit locale prefix", async () => {
    const mockLocale = { value: "en" };
    const setLocale = vi.fn(async (lang: string) => {
      mockLocale.value = lang;
    });
    setMockI18n({
      get locale() {
        return mockLocale.value;
      },
      setLocale,
    });
    setMockCookie("comvi_locale", "de");

    await runMiddleware({
      path: "/uk/about",
      fullPath: "/uk/about",
    });

    expect(setLocale).toHaveBeenCalledWith("uk");
    const localeCookie = useCookie("comvi_locale");
    expect(localeCookie.value).toBe("uk");
  });

  describe("locale cookie attributes", () => {
    it("writes the cookie with the attributes the detection config asks for", async () => {
      setLocaleOptions({
        localeCookie: { maxAge: 600, sameSite: "strict", domain: ".example.com", secure: false },
      });

      await runMiddleware({ path: "/", fullPath: "/" });

      expect(getMockCookieOptions("comvi_locale")).toEqual({
        maxAge: 600,
        path: "/",
        sameSite: "strict",
        domain: ".example.com",
        secure: false,
      });
    });

    it("writes a year-long secure lax cookie when detection configures no attributes", async () => {
      setLocaleOptions();

      await runMiddleware({ path: "/", fullPath: "/" });

      expect(getMockCookieOptions("comvi_locale")).toEqual({
        maxAge: 31536000,
        path: "/",
        sameSite: "lax",
        domain: undefined,
        secure: true,
      });
    });

    it("drops the secure flag in a dev build so localhost HTTP keeps the cookie", async () => {
      vi.stubGlobal("__COMVI_TEST_DEV__", true);
      setLocaleOptions({ localeCookie: { secure: true } });

      await runMiddleware({ path: "/", fullPath: "/" });

      expect(getMockCookieOptions("comvi_locale")).toMatchObject({ secure: false });
    });

    it("keeps Secure for SameSite=None in a dev build too: a browser drops it otherwise", async () => {
      vi.stubGlobal("__COMVI_TEST_DEV__", true);
      setLocaleOptions({ localeCookie: { sameSite: "none" } });

      await runMiddleware({ path: "/", fullPath: "/" });

      expect(getMockCookieOptions("comvi_locale")).toMatchObject({
        sameSite: "none",
        secure: true,
      });
    });

    it("creates no cookie at all when browser detection is disabled", async () => {
      setLocaleOptions({ localeCookie: false, localeDetection: false });
      setMockCookie("comvi_locale", "uk");

      const result = await runMiddleware({ path: "/", fullPath: "/" });

      expect(result).toBeUndefined();
      expect(getMockCookieOptions("comvi_locale")).toBeUndefined();
      expect(rendered().value).toBe("en");
    });

    it("reads and writes an older @comvi/nuxt's i18n_locale with localeCookie: { name: 'i18n_locale' }", async () => {
      setLocaleOptions({ localeCookie: { name: "i18n_locale" } });
      setMockCookie("i18n_locale", "de");

      expect(await runMiddleware({ path: "/", fullPath: "/" })).toEqual({
        path: "/de",
        redirectCode: 307,
      });

      await runMiddleware({ path: "/uk/about", fullPath: "/uk/about" });
      expect(getMockCookieWrites("i18n_locale").at(-1)).toBe("uk");
      expect(getMockCookieWrites("comvi_locale")).toEqual([]);
    });

    it("ignores a stored preference at the root path when useCookie is disabled", async () => {
      setLocaleOptions({ localeCookie: false });
      setMockCookie("comvi_locale", "uk");

      const result = await runMiddleware({ path: "/", fullPath: "/" });

      expect(result).toBeUndefined();
      expect(rendered().value).toBe("en");
    });
  });

  describe("routes the middleware never rewrites", () => {
    it.each(["/_nuxt/app.js", "/api", "/api/health"])(
      "leaves %s untouched even in always mode",
      async (path) => {
        mockRuntimeConfig.public.comvi.localePrefix = "always";

        const result = await runMiddleware({ path, fullPath: path });

        expect(result).toBeUndefined();
      },
    );
  });

  describe("Accept-Language detection", () => {
    it("keeps an explicit path locale over the Accept-Language header", async () => {
      setServerMode(true);
      setMockRequestHeaders({ "accept-language": "uk" });

      const result = await runMiddleware({ path: "/de/about", fullPath: "/de/about" });

      expect(result).toBeUndefined();
      expect(rendered().value).toBe("de");
    });

    it("skips header detection entirely when browser detection is disabled", async () => {
      setServerMode(true);
      setLocaleOptions({ localeCookie: false, localeDetection: false });
      setMockRequestHeaders({ "accept-language": "uk" });

      const result = await runMiddleware({ path: "/", fullPath: "/" });

      expect(result).toBeUndefined();
      expect(rendered().value).toBe("en");
    });

    it("resolves the fallback locale when the request sends no Accept-Language header", async () => {
      setServerMode(true);
      setLocaleOptions({ localeCookie: false });

      const result = await runMiddleware({ path: "/", fullPath: "/" });

      expect(result).toBeUndefined();
      expect(rendered().value).toBe("en");
    });
  });

  it("does not rewrite the cookie that already holds the rendered locale", async () => {
    setMockCookie("comvi_locale", "de");

    await runMiddleware({ path: "/de/about", fullPath: "/de/about" });

    // Only the value the test itself seeded: the middleware added no Set-Cookie.
    expect(getMockCookieWrites("comvi_locale")).toEqual(["de"]);
  });

  it("does not rewrite the cookie when the preserved preference is still intact", async () => {
    const setLocale = vi.fn(async () => {});
    setMockI18n({ locale: "de", setLocale });
    setMockCookie("comvi_locale", "de");

    await runMiddleware({ path: "/plurals", fullPath: "/plurals" });

    expect(getMockCookieWrites("comvi_locale")).toEqual(["de"]);
  });

  it("stores the locale that actually rendered when switching to the path-implied default fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The core's contract: a refused switch resolves with the Error, the locale stays.
    const setLocale = vi.fn(async () => new Error("Network error"));
    setMockI18n({ locale: "de", setLocale });
    setMockCookie("comvi_locale", "en");

    const result = await runMiddleware({ path: "/plurals", fullPath: "/plurals" });

    expect(result).toEqual({ path: "/de/plurals", redirectCode: 307 });
    // Reported through the instance's `onError`: the middleware adds no console output.
    expect(warnSpy).not.toHaveBeenCalled();
    // `/plurals` names the default locale, which records nothing (routing contract 2.4);
    // the redirected `/de/plurals` names de and records it.
    expect(useCookie("comvi_locale").value).toBe("en");
  });

  describe("query parameter detection", () => {
    const withQueryParam = ({ cookie = false }: { cookie?: boolean } = {}) => {
      setLocaleOptions({
        ...(cookie ? {} : { localeCookie: false }),
        localeDetection: { queryParam: "lang" },
      });
    };

    it("uses the query locale in never mode without redirecting (forest-page shape)", async () => {
      setServerMode(true);
      mockRuntimeConfig.public.comvi.localePrefix = "never";
      withQueryParam();
      setMockRequestHeaders({ "accept-language": "uk,en;q=0.8" });

      const result = await runMiddleware({
        path: "/my-forest",
        fullPath: "/my-forest?lang=de",
        query: { lang: "de" },
      });

      expect(result).toBeUndefined();
      const localeState = rendered();
      expect(localeState.value).toBe("de");
    });

    it("prefers the query locale over the cookie", async () => {
      withQueryParam({ cookie: true });
      setMockCookie("comvi_locale", "de");

      const result = await runMiddleware({
        path: "/",
        fullPath: "/?lang=uk",
        query: { lang: "uk" },
      });

      expect(result).toEqual({ path: "/uk?lang=uk", redirectCode: 307 });
      const localeState = rendered();
      expect(localeState.value).toBe("uk");
    });

    it("keeps an explicit path prefix over the query locale", async () => {
      withQueryParam();

      const result = await runMiddleware({
        path: "/de/about",
        fullPath: "/de/about?lang=uk",
        query: { lang: "uk" },
      });

      expect(result).toBeUndefined();
      const localeState = rendered();
      expect(localeState.value).toBe("de");
    });

    it("keeps an explicit default path locale authoritative after canonicalization", async () => {
      withQueryParam();

      const firstResult = await runMiddleware({
        path: "/en/about",
        fullPath: "/en/about?lang=de&sort=asc#details",
        query: { lang: "de", sort: "asc" },
      });

      expect(firstResult).toEqual({ path: "/about?lang=en&sort=asc#details", redirectCode: 307 });

      const secondResult = await runMiddleware({
        path: "/about",
        fullPath: "/about?lang=en&sort=asc#details",
        query: { lang: "en", sort: "asc" },
      });

      expect(secondResult).toBeUndefined();
      const localeState = rendered();
      expect(localeState.value).toBe("en");
    });

    it("keeps an explicit path locale authoritative when never mode removes its prefix", async () => {
      mockRuntimeConfig.public.comvi.localePrefix = "never";
      withQueryParam();

      const firstResult = await runMiddleware({
        path: "/de/about",
        fullPath: "/de/about?lang=uk&sort=asc#details",
        query: { lang: "uk", sort: "asc" },
      });

      expect(firstResult).toEqual({ path: "/about?lang=de&sort=asc#details", redirectCode: 307 });

      const secondResult = await runMiddleware({
        path: "/about",
        fullPath: "/about?lang=de&sort=asc#details",
        query: { lang: "de", sort: "asc" },
      });

      expect(secondResult).toBeUndefined();
      const localeState = rendered();
      expect(localeState.value).toBe("de");
    });

    it("beats the implied default of a prefixless path in as-needed mode", async () => {
      withQueryParam();

      const result = await runMiddleware({
        path: "/about",
        fullPath: "/about?lang=de",
        query: { lang: "de" },
      });

      expect(result).toEqual({ path: "/de/about?lang=de", redirectCode: 307 });
      const localeState = rendered();
      expect(localeState.value).toBe("de");
    });

    it("ignores query values outside the locale allowlist", async () => {
      withQueryParam({ cookie: true });
      setMockCookie("comvi_locale", "de");

      const result = await runMiddleware({
        path: "/",
        fullPath: "/?lang=xx",
        query: { lang: "xx" },
      });

      // The redirect names the locale it goes to (review item 1).
      expect(result).toEqual({ path: "/de?lang=de", redirectCode: 307 });
      const localeState = rendered();
      expect(localeState.value).toBe("de");
    });

    it("tolerates a route that carries no query object at all", async () => {
      withQueryParam();

      const result = await runMiddleware({ path: "/about", fullPath: "/about" });

      expect(result).toBeUndefined();
      expect(rendered().value).toBe("en");
    });

    it("leaves the redirect suffix untouched when the URL carries no locale query parameter", async () => {
      withQueryParam();

      const result = await runMiddleware({
        path: "/en/about",
        fullPath: "/en/about?sort=asc",
        query: { sort: "asc" },
      });

      expect(result).toEqual({ path: "/about?sort=asc", redirectCode: 307 });
    });

    it("updates the cookie to the query-selected locale instead of preserving the stored one", async () => {
      withQueryParam({ cookie: true });
      setMockCookie("comvi_locale", "uk");

      const result = await runMiddleware({
        path: "/about",
        fullPath: "/about?lang=de",
        query: { lang: "de" },
      });

      expect(result).toEqual({ path: "/de/about?lang=de", redirectCode: 307 });
      // Recorded when the navigation lands on de's prefixed URL, the redirect followed.
      await runMiddleware({
        path: "/de/about",
        fullPath: "/de/about?lang=de",
        query: { lang: "de" },
      });
      expect(useCookie("comvi_locale").value).toBe("de");
    });

    it("ignores the query parameter when not configured", async () => {
      mockRuntimeConfig.public.comvi.localePrefix = "never";

      const result = await runMiddleware({
        path: "/my-forest",
        fullPath: "/my-forest?lang=de",
        query: { lang: "de" },
      });

      expect(result).toBeUndefined();
      const localeState = rendered();
      expect(localeState.value).toBe("en");
    });
  });
});

describe("i18n middleware: localeCookie and localeDetection, the shared vocabulary", () => {
  beforeEach(() => {
    resetMocks();
    setMockI18n(fakeInstance("en"));
    setServerMode(true);
    setCustomResolveAcceptLanguage(undefined);
  });

  const detection = (fields: Record<string, unknown>) => {
    mockRuntimeConfig.public.comvi.localeDetection = {
      order: ["query", "cookie", "accept-language"],
      redirectOn: "root",
      ...fields,
    };
  };

  it("walks localeDetection.order: Accept-Language before the cookie when asked", async () => {
    detection({ order: ["accept-language", "cookie"] });
    setMockCookie("comvi_locale", "de");
    setMockRequestHeaders({ "accept-language": "uk" });

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(rendered().value).toBe("uk");
  });

  it("ignores an unknown order entry instead of reading Accept-Language for it", async () => {
    detection({ order: ["bogus"] });
    setMockRequestHeaders({ "accept-language": "uk" });

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(rendered().value).toBe("en");
  });

  it("reads the locale from headerName when header is in the order", async () => {
    detection({ order: ["header", "cookie"], headerName: "x-locale" });
    setMockCookie("comvi_locale", "de");
    setMockRequestHeaders({ "x-locale": "uk" });

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(rendered().value).toBe("uk");
  });

  it("does not read headerName unless header is in the order", async () => {
    detection({ headerName: "x-locale" });
    setMockRequestHeaders({ "x-locale": "uk" });

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(rendered().value).toBe("en");
  });

  it("uses the app's resolveAcceptLanguage with the default locale", async () => {
    const custom = vi.fn(() => "de");
    setCustomResolveAcceptLanguage(custom);
    setMockRequestHeaders({ "accept-language": "uk" });

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(custom).toHaveBeenCalledWith("uk", ["en", "de", "uk"], "en");
    expect(rendered().value).toBe("de");
  });

  it("localeCookie: false neither reads nor writes the cookie", async () => {
    mockRuntimeConfig.public.comvi.localeCookie = false;
    setMockCookie("comvi_locale", "de");

    await runMiddleware({ path: "/", fullPath: "/" });

    expect(rendered().value).toBe("en");
    expect(getMockCookieOptions("comvi_locale")).toBeUndefined();
  });

  it("writes the cookie a localeCookie object names, with its attributes", async () => {
    mockRuntimeConfig.public.comvi.localeCookie = {
      name: "LANG",
      maxAge: 600,
      secure: true,
      sameSite: "strict",
      domain: ".example.com",
    };

    await runMiddleware({ path: "/de/about", fullPath: "/de/about" });

    expect(getMockCookieOptions("LANG")).toEqual({
      maxAge: 600,
      path: "/",
      sameSite: "strict",
      domain: ".example.com",
      secure: true,
    });
    expect(useCookie("LANG").value).toBe("de");
  });
});

describe("i18n middleware: a pending switch and the navigations after it", () => {
  beforeEach(() => {
    resetMocks();
    setServerMode(false);
  });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("a navigation in the locale on screen supersedes a pending switch: it asks for that locale, the stale run ends its navigation and records nothing", async () => {
    const i18n = deferredInstance("en");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");

    const first = runMiddleware({ path: "/uk/admin", fullPath: "/uk/admin" });
    await tick();
    expect(i18n.targets).toEqual(["uk"]);
    const second = runMiddleware({ path: "/plurals", fullPath: "/plurals" });
    await tick();
    // The newer navigation asks for the locale on screen, which ends uk's pending switch.
    expect(i18n.targets).toEqual(["uk", "en"]);
    i18n.resolve(0);
    i18n.land(1);

    expect(await first).toMatchObject({ type: 8 });
    expect(await second).toBeUndefined();
    expect(i18n.locale).toBe("en");
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it("a switch that fails redirects to the URL of the locale on screen and records it", async () => {
    const i18n = deferredInstance("en");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");

    const run = runMiddleware({ path: "/uk/admin", fullPath: "/uk/admin?x=1" });
    await tick();
    i18n.fail(0);

    expect(await run).toEqual({ path: "/admin?x=1", redirectCode: 307 });
    expect(useCookie("comvi_locale").value).toBe("en");
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it("a superseded switch that FAILS after a navigation in the locale on screen ends its navigation and records nothing", async () => {
    const i18n = deferredInstance("en");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");

    const first = runMiddleware({ path: "/uk/admin", fullPath: "/uk/admin" });
    await tick();
    const second = runMiddleware({ path: "/plurals", fullPath: "/plurals" });
    await tick();
    // uk's switch fails after the newer navigation: the stale run must not redirect.
    i18n.fail(0);
    expect(await first).toMatchObject({ type: 8 });
    i18n.land(1);
    expect(await second).toBeUndefined();
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it.each([
    ["on the server", () => setServerMode(true)],
    [
      "in an SPA's hydration",
      () => Object.assign(useNuxtApp(), { isHydrating: true, payload: { serverRendered: false } }),
    ],
  ])(
    "%s a superseded run returns nothing (Nuxt answers an Error there with the error page)",
    async (_, where) => {
      where();
      const i18n = deferredInstance("en");
      setMockI18n(i18n);
      setMockCookie("comvi_locale", "en");

      const navigate = (path: string) => {
        const to = { params: {}, path, fullPath: path };
        start(to);
        return middleware(to);
      };
      const first = navigate("/uk/admin");
      await tick();
      const second = navigate("/plurals");
      await tick();
      i18n.resolve(0);
      i18n.land(1);

      expect(await first).toBeUndefined();
      await second;
    },
  );

  it("a <NuxtLinkLocale locale> switch superseded by a navigation in the locale on screen records that locale", async () => {
    const i18n = deferredInstance("en");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");
    // The link's click goes to the switch's prefixed URL.
    const first = runMiddleware({ path: "/uk/admin", fullPath: "/uk/admin" });
    await tick();
    const second = runMiddleware({ path: "/plurals", fullPath: "/plurals" });
    await tick();
    i18n.resolve(0);
    i18n.land(1);
    await first;
    await second;

    expect(useCookie("comvi_locale").value).toBe("en");
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it("a real stored preference survives an unrelated cancelled switch (en on screen, cookie uk)", async () => {
    const i18n = deferredInstance("en");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "uk");

    const first = runMiddleware({ path: "/de/admin", fullPath: "/de/admin" });
    await tick();
    const second = runMiddleware({ path: "/plurals", fullPath: "/plurals" });
    await tick();
    i18n.resolve(0);
    i18n.land(1);
    await first;
    await second;

    expect(getMockCookieWrites("comvi_locale")).toEqual(["uk"]);
  });

  it("a real stored preference survives a cancelled switch away from it (uk on screen, cookie uk)", async () => {
    const i18n = deferredInstance("uk");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "uk");

    const first = runMiddleware({ path: "/plurals", fullPath: "/plurals" });
    await tick();
    const second = runMiddleware({ path: "/about", fullPath: "/about" });
    await tick();
    i18n.resolve(0);
    i18n.land(1);
    await first;
    await second;

    expect(getMockCookieWrites("comvi_locale")).toEqual(["uk"]);
  });
});

describe("a generated internal target stays same-origin (review item 2)", () => {
  beforeEach(() => {
    resetMocks();
    setMockI18n(fakeInstance("en"));
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  });

  it.each([
    ["/en//evil.com", "/evil.com"],
    ["/en/\\evil.com", "/evil.com"],
    ["/en//\\evil.com", "/evil.com"],
  ])("%s redirects to %s, never to another origin", async (path, target) => {
    const result = await middleware({ params: {}, path, fullPath: path, query: {} });

    expect(result).toEqual({ path: target, redirectCode: 307 });
  });

  it("an encoded slash is segment data: /en/a%2Fb redirects to /a%2Fb", async () => {
    const result = await middleware({
      params: {},
      path: "/en/a%2Fb",
      fullPath: "/en/a%2Fb",
      query: {},
    });

    expect(result).toEqual({ path: "/a%2Fb", redirectCode: 307 });
  });
});

describe("the browser records a navigation's locale when it commits (review item 5)", () => {
  beforeEach(() => {
    resetMocks();
    setMockI18n(fakeInstance("en"));
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    setMockCookie("comvi_locale", "en");
  });

  it("a later guard aborts the navigation to /de/about: nothing is written", async () => {
    await middleware({ params: {}, path: "/de/about", fullPath: "/de/about", query: {} });
    endNavigation({ type: 4 });

    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it("the same navigation lands: de is written once", async () => {
    await middleware({ params: {}, path: "/de/about", fullPath: "/de/about", query: {} });
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
    endNavigation();

    expect(getMockCookieWrites("comvi_locale")).toEqual(["en", "de"]);
  });

  it("a plain link to /about?lang=de shows de and records nothing; its redirect to /de/about?lang=de records de", async () => {
    setLocaleOptions({ localeDetection: { queryParam: "lang" } });
    const result = await middleware({
      params: {},
      path: "/about",
      fullPath: "/about?lang=de",
      query: { lang: "de" },
    });
    expect(result).toEqual({ path: "/de/about?lang=de", redirectCode: 307 });
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
    await middleware({
      params: {},
      path: "/de/about",
      fullPath: "/de/about?lang=de",
      query: { lang: "de" },
    });
    endNavigation();

    expect(getMockCookieWrites("comvi_locale")).toEqual(["en", "de"]);
  });
});
