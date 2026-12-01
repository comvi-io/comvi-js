import { describe, it, expect, beforeEach, vi } from "vitest";
import * as nuxtAppMocks from "./mocks/nuxt-app";
import {
  resetMocks,
  setMockRoute,
  mockRuntimeConfig,
  setRouterResolveOverride,
} from "./mocks/nuxt-app";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { htmlAttrsOf } from "../src/runtime/utils/html-attrs";
import { useRouteConfig } from "../src/runtime/composables/useRouteConfig";
import { useState } from "#app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { namesOf } from "../src/routes";
import type { RouteLocationRaw } from "vue-router";

describe("useLocalePath", () => {
  beforeEach(() => {
    resetMocks();
  });

  it("preserves query/hash and replaces existing prefix", () => {
    const localePath = useLocalePath();

    expect(localePath("/de/about?x=1#top", "uk")).toBe("/uk/about?x=1#top");
  });

  it("handles route objects via router.resolve", () => {
    const localePath = useLocalePath();

    const result = localePath({ name: "about", query: { q: "1" }, hash: "#top" }, "de");
    expect(result).toBe("/de/about?q=1#top");
  });

  it("keeps named route without locale suffix for default locale in as-needed mode", () => {
    const localePath = useLocalePath();

    const result = localePath({ name: "about___de" }, "en");
    expect(result).toBe("/about");
  });

  it("handles route objects with array query values", () => {
    const localePath = useLocalePath();

    const result = localePath({ name: "search", query: { tag: ["a", "b"] } }, "de");
    expect(result).toBe("/de/search?tag=a&tag=b");
  });

  it("handles route objects with undefined query values (filters them out)", () => {
    const localePath = useLocalePath();

    const result = localePath({ name: "search", query: { keep: "yes", drop: undefined } }, "de");
    expect(result).toBe("/de/search?keep=yes");
  });

  it("handles route object with path property", () => {
    const localePath = useLocalePath();

    const result = localePath({ path: "/contact" }, "de");
    expect(result).toBe("/de/contact");
  });

  it("handles string paths without leading slash", () => {
    const localePath = useLocalePath();

    const result = localePath("about", "de");
    expect(result).toBe("/de/about");
  });

  it("normalizes a slashless path before stripping its locale prefix", () => {
    const localePath = useLocalePath();

    expect(localePath("de/about", "uk")).toBe("/uk/about");
  });

  it("returns root path for default locale in as-needed mode", () => {
    const localePath = useLocalePath();

    expect(localePath("/")).toBe("/");
  });

  it("prefixes all locales in always mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const localePath = useLocalePath();

    expect(localePath("/about", "en")).toBe("/en/about");
    expect(localePath("/about", "de")).toBe("/de/about");
  });

  it("never prefixes in never mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    const localePath = useLocalePath();

    expect(localePath("/about", "de")).toBe("/about");
  });

  it("falls back to path property when router.resolve throws", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath({ path: "/settings" }, "de");
    expect(result).toBe("/de/settings");
  });

  it("falls back to named route with query/hash when router.resolve throws", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath(
      { name: "dashboard", query: { tab: "stats", ids: [1, 2] }, hash: "#section" },
      "de",
    );
    expect(result).toBe("/de/dashboard?tab=stats&ids=1&ids=2#section");
  });

  it("handles empty query in named route fallback", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath({ name: "home" }, "de");
    expect(result).toBe("/de/home");
  });

  it("falls back to the route name when the route object carries no usable path", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath({ name: "dashboard", path: undefined }, "de");

    expect(result).toBe("/de/dashboard");
  });

  it("adds no query suffix for a named route whose query object is empty", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    expect(localePath({ name: "home", query: {} }, "de")).toBe("/de/home");
  });

  it("falls back to the locale root when the router resolves to an empty path", () => {
    setRouterResolveOverride(() => ({ fullPath: "" }));
    const localePath = useLocalePath();

    expect(localePath({ name: "about" }, "de")).toBe("/de");
  });

  it("synthesizes a path from query and hash when the route name is empty", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath({ name: undefined, query: { a: "b" }, hash: "#top" }, "de");

    expect(result).toBe("/de?a=b#top");
  });

  it("filters null/undefined from array query values in fallback", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath(
      { name: "search", query: { tag: ["a", null, undefined, "b"] } },
      "de",
    );
    expect(result).toBe("/de/search?tag=a&tag=b");
  });
});

describe("useLocalePath - named routes", () => {
  beforeEach(() => {
    resetMocks();
  });

  /** Records what reaches the router so the generated route name is observable. */
  const captureResolve = () => {
    const seen: unknown[] = [];
    setRouterResolveOverride((to) => {
      seen.push(to);
      return { fullPath: "/resolved", path: "/resolved", href: "/resolved" };
    });
    return seen;
  };

  it.each([
    { mode: "as-needed" as const, locale: "de", expectedName: "about___de" },
    { mode: "as-needed" as const, locale: "en", expectedName: "about" },
    { mode: "always" as const, locale: "en", expectedName: "about___en" },
    { mode: "never" as const, locale: "de", expectedName: "about" },
  ])(
    "resolves the named route as $expectedName for $locale in $mode mode",
    ({ mode, locale, expectedName }) => {
      mockRuntimeConfig.public.comvi.localePrefix = mode;
      // The name tables the module writes for the clones of `about` in this mode.
      const clones = { "as-needed": ["de", "uk"], always: ["en", "de", "uk"], never: [] }[mode];
      setPathnames(
        undefined,
        namesOf(
          clones.map((l) => ({ name: `about___${l}`, path: "/" })),
          ["en", "de", "uk"],
        ),
      );
      const seen = captureResolve();
      const localePath = useLocalePath();

      localePath({ name: "about" }, locale);

      expect(seen).toEqual([{ name: expectedName }]);
    },
  );

  it("replaces a manually supplied locale suffix with the target locale", () => {
    setPathnames(
      undefined,
      namesOf(
        [
          { name: "about___de", path: "/de" },
          { name: "about___uk", path: "/uk" },
        ],
        ["en", "de", "uk"],
      ),
    );
    const seen = captureResolve();
    const localePath = useLocalePath();

    localePath({ name: "about___uk" }, "de");

    expect(seen).toEqual([{ name: "about___de" }]);
  });

  it("leaves a route object whose name is undefined to the router untouched", () => {
    const seen = captureResolve();
    const localePath = useLocalePath();

    // vue-router's RouteLocationRaw has no member carrying both `path` and
    // `name`; this test exists because callers still spread such objects.
    localePath({ path: "/about", name: undefined } as RouteLocationRaw, "de");

    expect(seen).toEqual([{ path: "/about", name: undefined }]);
  });

  it("uses string paths verbatim instead of resolving them through the router", () => {
    const seen = captureResolve();
    const localePath = useLocalePath();

    expect(localePath("/about", "de")).toBe("/de/about");
    expect(seen).toEqual([]);
  });

  it("drops null and undefined scalar query values in the named-route fallback", () => {
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });
    const localePath = useLocalePath();

    const result = localePath(
      { name: "search", query: { keep: "yes", drop: undefined, gone: null } },
      "de",
    );

    expect(result).toBe("/de/search?keep=yes");
  });
});

describe("useLocalePath - trailing slashes", () => {
  beforeEach(() => {
    resetMocks();
  });

  it("preserves trailing slash on non-root paths", () => {
    const localePath = useLocalePath();

    expect(localePath("/about/", "de")).toBe("/de/about/");
  });

  it("preserves trailing slash for default locale in as-needed mode", () => {
    const localePath = useLocalePath();

    expect(localePath("/about/", "en")).toBe("/about/");
  });

  it("preserves trailing slash in always mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const localePath = useLocalePath();

    expect(localePath("/about/", "en")).toBe("/en/about/");
  });

  it("does not add trailing slash to root locale path", () => {
    const localePath = useLocalePath();

    expect(localePath("/", "de")).toBe("/de");
  });
});

describe("useSwitchLocalePath", () => {
  beforeEach(() => {
    resetMocks();
  });

  const enableQueryParamDetection = () => {
    const detection = mockRuntimeConfig.public.comvi.localeDetection;
    mockRuntimeConfig.public.comvi.localeDetection = {
      ...(detection || { order: [], redirectOn: "root" as const }),
      queryParam: "lang",
    };
  };

  it("keeps query/hash when switching locales", () => {
    setMockRoute({
      path: "/de/products",
      fullPath: "/de/products?sort=asc#list",
    });

    const switchLocalePath = useSwitchLocalePath();
    expect(switchLocalePath("uk")).toBe("/uk/products?sort=asc#list");
  });

  it("falls back to default locale for invalid input, silently outside dev builds", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    setMockRoute({ path: "/about", fullPath: "/about" });
    useState<string>("i18n-locale", () => "en");

    const switchLocalePath = useSwitchLocalePath();

    // "es" is unsupported, so it falls back to "en", the locale on screen: its public path.
    expect(switchLocalePath("es")).toBe("/about");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("warns in a dev build when switchLocalePath is called with an unknown locale", () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    setMockRoute({ path: "/about", fullPath: "/about" });
    useState<string>("i18n-locale", () => "en");

    const switchLocalePath = useSwitchLocalePath();

    expect(switchLocalePath("es")).toBe("/about");
    expect(warnSpy).toHaveBeenCalledWith(
      '[@comvi/nuxt] switchLocalePath called with invalid locale "es". ' +
        "Available locales: en, de, uk",
    );
  });

  it.each([
    {
      mode: "never" as const,
      currentPath: "/my-forest?lang=de&sort=asc#list",
      targetLocale: "uk",
      // The transit URL names uk by its prefix; the middleware answers with /my-forest.
      expectedPath: "/uk/my-forest?lang=uk&sort=asc#list",
    },
    {
      mode: "as-needed" as const,
      currentPath: "/de/products?lang=de&sort=asc#list",
      targetLocale: "en",
      // A switch to the default locale names it (routing contract 2.4).
      expectedPath: "/en/products?lang=en&sort=asc#list",
    },
    {
      mode: "always" as const,
      currentPath: "/de/products?lang=de&sort=asc#list",
      targetLocale: "uk",
      expectedPath: "/uk/products?lang=uk&sort=asc#list",
    },
  ])(
    "synchronizes the configured locale query when switching in $mode mode",
    ({ mode, currentPath, targetLocale, expectedPath }) => {
      enableQueryParamDetection();
      mockRuntimeConfig.public.comvi.localePrefix = mode;
      setMockRoute({ path: currentPath.split(/[?#]/)[0], fullPath: currentPath });

      const switchLocalePath = useSwitchLocalePath();

      expect(switchLocalePath(targetLocale)).toBe(expectedPath);
    },
  );

  it("does not add the configured locale query when the current URL does not carry it", () => {
    enableQueryParamDetection();
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    setMockRoute({
      path: "/my-forest",
      fullPath: "/my-forest?sort=asc#list",
    });

    const switchLocalePath = useSwitchLocalePath();

    // Under `never` the switch to another locale names it by its prefix (review item 6).
    expect(switchLocalePath("uk")).toBe("/uk/my-forest?sort=asc#list");
  });
});

describe("useLocaleRoute", () => {
  beforeEach(() => {
    resetMocks();
  });

  it("returns a resolved route with localized path", () => {
    const localeRoute = useLocaleRoute();

    const resolved = localeRoute("/about", "de");
    expect(resolved!.fullPath).toBe("/de/about");
  });

  it("resolves route objects through the localized path", () => {
    const localeRoute = useLocaleRoute();

    const resolved = localeRoute({ name: "about", query: { q: "1" } }, "de");

    expect(resolved!.fullPath).toBe("/de/about?q=1");
  });

  it("leaves the path unprefixed in never mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    const localeRoute = useLocaleRoute();

    const resolved = localeRoute("/about", "de");

    expect(resolved!.fullPath).toBe("/about");
  });

  it("returns undefined when the router cannot resolve the localized path", () => {
    const localeRoute = useLocaleRoute();
    setRouterResolveOverride(() => {
      throw new Error("No route found");
    });

    const resolved = localeRoute("/about", "de");

    expect(resolved).toBeUndefined();
  });
});

describe("useLocaleHead", () => {
  beforeEach(() => {
    resetMocks();
  });

  /** German and Ukrainian carry a language tag, French no locale object at all. */
  const withMixedLocaleObjects = () => {
    mockRuntimeConfig.public.comvi.locales = ["en", "de", "uk", "fr"];
    mockRuntimeConfig.public.comvi.localeObjects.de = {
      code: "de",
      name: "Deutsch",
      language: "de-DE",
    };
    mockRuntimeConfig.public.comvi.localeObjects.uk = {
      code: "uk",
      name: "Українська",
      language: "uk-UA",
    };
  };

  it("reads `language` everywhere: lang, dir, og:locale and every hreflang come from it", () => {
    // A locale whose code is not a language tag: each reader that looked at another
    // field would fall back to the code `brand-x`, and the expectations below would fail.
    setMockRoute({ path: "/brand-x/about", fullPath: "/brand-x/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "brand-x", "de"];
    mockRuntimeConfig.public.comvi.localeObjects["brand-x"] = {
      code: "brand-x",
      language: "ar-SA",
    };
    mockRuntimeConfig.public.comvi.localeObjects.de = { code: "de", language: "de-DE" };
    useState<string>("i18n-locale", () => "brand-x");

    const head = useLocaleHead({ baseUrl: "https://example.com" }).value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "ar-SA", dir: "rtl" });
    expect(htmlAttrsOf("brand-x", mockRuntimeConfig.public.comvi.localeObjects)).toStrictEqual({
      lang: "ar-SA",
      dir: "rtl",
    });
    expect(head.meta).toEqual([
      { property: "og:locale", content: "ar_SA" },
      { property: "og:locale:alternate", content: "en" },
      { property: "og:locale:alternate", content: "de_DE" },
    ]);
    const links = head.link as Array<Record<string, string>>;
    expect(links.filter((link) => link.hreflang).map((link) => link.hreflang)).toEqual([
      "en",
      "ar-SA",
      "de-DE",
      "x-default",
    ]);
  });

  it("puts app.baseURL between the origin and every path (routing contract 2.5)", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    mockRuntimeConfig.app.baseURL = "/shop/";
    mockRuntimeConfig.public.comvi.locales = ["en", "de"];
    useState<string>("i18n-locale", () => "de");

    const head = useLocaleHead({ baseUrl: "https://example.com" }).value as Record<string, unknown>;
    const links = head.link as Array<Record<string, string>>;

    expect(links.map((link) => link.href)).toEqual([
      "https://example.com/shop/de/about",
      "https://example.com/shop/about",
      "https://example.com/shop/de/about",
      "https://example.com/shop/about",
    ]);
  });

  it.each(["https://example.com/shop", "https://example.com/shop/"])(
    "a baseUrl that already ends with app.baseURL (%s) gets it once (review item 16)",
    (baseUrl) => {
      setMockRoute({ path: "/about", fullPath: "/about" });
      mockRuntimeConfig.app.baseURL = "/shop/";
      mockRuntimeConfig.public.comvi.locales = ["en", "de"];
      useState<string>("i18n-locale", () => "en");

      const head = useLocaleHead({ baseUrl }).value as Record<string, unknown>;
      const canonical = (head.link as Array<Record<string, string>>)[0]!.href;

      expect(canonical).toBe("https://example.com/shop/about");
    },
  );

  it("emits OpenGraph locale meta for the current locale and every alternate", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    withMixedLocaleObjects();

    const headConfig = useLocaleHead({ baseUrl: "https://example.com" });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.meta).toEqual([
      { property: "og:locale", content: "de_DE" },
      { property: "og:locale:alternate", content: "en" },
      { property: "og:locale:alternate", content: "uk_UA" },
      { property: "og:locale:alternate", content: "fr" },
    ]);
  });

  it("replaces every hyphen in a script-and-region language tag, not only the first", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    withMixedLocaleObjects();
    mockRuntimeConfig.public.comvi.localeObjects.uk = {
      code: "uk",
      name: "Traditional Chinese (Taiwan)",
      language: "zh-Hant-TW",
    };

    const headConfig = useLocaleHead({ baseUrl: "https://example.com" });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.meta).toContainEqual({ property: "og:locale:alternate", content: "zh_Hant_TW" });
  });

  it("uses each locale's language for the hreflang of its alternate link", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    withMixedLocaleObjects();

    const headConfig = useLocaleHead({
      baseUrl: "https://example.com",
      addCanonical: false,
    });
    const links = (headConfig.value as Record<string, unknown>).link as Array<
      Record<string, string>
    >;

    expect(links.map((link) => link.hreflang)).toEqual(["en", "de-DE", "uk-UA", "fr", "x-default"]);
  });

  it("falls back to the locale code for a locale that has no locale object", () => {
    setMockRoute({ path: "/fr/about", fullPath: "/fr/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "fr"];
    useState<string>("i18n-locale", () => "fr");

    const headConfig = useLocaleHead({
      addAlternateLinks: false,
      addCanonical: false,
      addDir: false,
    });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "fr" });
  });

  it("writes dir from the locale's own direction when its locale object declares none", () => {
    // `dir` is documented as defaulting to "ltr", and `addDir` as on by
    // default. Omitting the attribute honoured neither: an app that configured
    // `locales: ["en", "de"]` — the shape the docs open with — shipped <html>
    // with no direction at all.
    setMockRoute({ path: "/about", fullPath: "/about" });
    useState<string>("i18n-locale", () => "en");

    const headConfig = useLocaleHead({ addAlternateLinks: false, addCanonical: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "en", dir: "ltr" });
  });

  it("writes dir for a locale configured as a plain string, with no locale object at all", () => {
    setMockRoute({ path: "/fr/about", fullPath: "/fr/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "fr"];
    useState<string>("i18n-locale", () => "fr");

    const headConfig = useLocaleHead({ addAlternateLinks: false, addCanonical: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "fr", dir: "ltr" });
  });

  it("derives dir from the same tag as lang, so an opaque code follows its language", () => {
    // `lang` is `language || code`. A locale keyed by something that is not a
    // language tag — a brand, a variant name, a CMS id — carries its real tag
    // in `language`, and reading `dir` off the key instead would ship
    // <html lang="ar" dir="ltr">: the two attributes disagreeing about the same
    // locale.
    setMockRoute({ path: "/foo/about", fullPath: "/foo/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "foo"];
    mockRuntimeConfig.public.comvi.localeObjects.foo = {
      code: "foo",
      name: "Arabic",
      language: "ar",
    };
    useState<string>("i18n-locale", () => "foo");

    const headConfig = useLocaleHead({ addAlternateLinks: false, addCanonical: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "ar", dir: "rtl" });
  });

  it("writes dir=rtl for an rtl language that declares no direction", () => {
    // The whole point of a default: the one locale where getting it wrong is
    // visible must not need the author to have remembered.
    setMockRoute({ path: "/ar/about", fullPath: "/ar/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "ar"];
    useState<string>("i18n-locale", () => "ar");

    const headConfig = useLocaleHead({ addAlternateLinks: false, addCanonical: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "ar", dir: "rtl" });
  });

  it("keeps a declared dir rather than overwriting it with the derived one", () => {
    // A regression guard on the branch order, not evidence that the fallback
    // works — it passed before the fallback existed, because the old code also
    // emitted a declared `dir`. What it pins is that adding the default did not
    // start ignoring what the author wrote: the fallback is a default, not an
    // override.
    setMockRoute({ path: "/ar/about", fullPath: "/ar/about" });
    mockRuntimeConfig.public.comvi.locales = ["en", "ar"];
    mockRuntimeConfig.public.comvi.localeObjects.ar = { code: "ar", name: "Arabic", dir: "ltr" };
    useState<string>("i18n-locale", () => "ar");

    const headConfig = useLocaleHead({ addAlternateLinks: false, addCanonical: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "ar", dir: "ltr" });
  });

  it("omits the dir attribute of an rtl locale when addDir is disabled", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    mockRuntimeConfig.public.comvi.localeObjects.de = { code: "de", name: "Deutsch", dir: "rtl" };

    const headConfig = useLocaleHead({
      addDir: false,
      addAlternateLinks: false,
      addCanonical: false,
    });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toStrictEqual({ lang: "de" });
  });

  it("omits htmlAttrs entirely when both lang and dir are disabled", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    mockRuntimeConfig.public.comvi.localeObjects.de = { code: "de", name: "Deutsch", dir: "rtl" };

    const headConfig = useLocaleHead({ addLang: false, addDir: false });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toBeUndefined();
  });

  it("derives the base URL from the request URL when no baseUrl is configured", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");

    const headConfig = useLocaleHead({ addAlternateLinks: false });
    const links = (headConfig.value as Record<string, unknown>).link as Array<
      Record<string, string>
    >;

    expect(links).toEqual([{ rel: "canonical", href: "https://example.com/de/about" }]);
  });

  it("trims a trailing slash from the configured base URL", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");

    const headConfig = useLocaleHead({
      baseUrl: "https://shop.example.com/",
      addAlternateLinks: false,
    });
    const links = (headConfig.value as Record<string, unknown>).link as Array<
      Record<string, string>
    >;

    expect(links).toEqual([{ rel: "canonical", href: "https://shop.example.com/de/about" }]);
  });

  it("emits no links when neither an option nor the request yields a base URL", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    vi.spyOn(nuxtAppMocks, "useRequestURL").mockImplementation(() => {
      throw new Error("no request URL outside a request");
    });

    const headConfig = useLocaleHead();
    const head = headConfig.value as Record<string, unknown>;

    expect(head.link).toBeUndefined();
    expect(head.htmlAttrs).toStrictEqual({ lang: "de", dir: "ltr" });
  });

  it("registers the head configuration with Nuxt", () => {
    const useHeadSpy = vi.spyOn(nuxtAppMocks, "useHead");
    setMockRoute({ path: "/about", fullPath: "/about" });

    const headConfig = useLocaleHead({ baseUrl: "https://example.com" });

    expect(useHeadSpy).toHaveBeenCalledWith(headConfig);
  });

  it("builds canonical and alternate links for current locale", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");

    const headConfig = useLocaleHead({ baseUrl: "https://example.com" });
    const head = headConfig.value as Record<string, unknown>;
    const links = head.link as Array<Record<string, string>>;

    expect(links).toEqual([
      { rel: "canonical", href: "https://example.com/de/about" },
      { rel: "alternate", hreflang: "en", href: "https://example.com/about" },
      { rel: "alternate", hreflang: "de", href: "https://example.com/de/about" },
      { rel: "alternate", hreflang: "uk", href: "https://example.com/uk/about" },
      { rel: "alternate", hreflang: "x-default", href: "https://example.com/about" },
    ]);
  });

  it("supports language/dir html attrs and trimming baseUrl slash", () => {
    setMockRoute({ path: "/de/about", fullPath: "/de/about" });
    useState<string>("i18n-locale", () => "de");
    mockRuntimeConfig.public.comvi.localeObjects.de = {
      code: "de",
      name: "Deutsch",
      language: "de-DE",
      dir: "rtl",
    };

    const headConfig = useLocaleHead({
      baseUrl: "https://example.com/",
      addCanonical: false,
      addAlternateLinks: false,
    });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.htmlAttrs).toEqual({
      lang: "de-DE",
      dir: "rtl",
    });
    expect(head.link).toBeUndefined();
  });

  it("can disable og/canonical/alternate output", () => {
    setMockRoute({ path: "/about", fullPath: "/about" });
    useState<string>("i18n-locale", () => "en");

    const headConfig = useLocaleHead({
      baseUrl: "https://example.com",
      addOgLocale: false,
      addCanonical: false,
      addAlternateLinks: false,
    });
    const head = headConfig.value as Record<string, unknown>;

    expect(head.meta).toBeUndefined();
    expect(head.link).toBeUndefined();
  });
});

describe("useRouteConfig", () => {
  beforeEach(() => {
    resetMocks();
  });

  it("builds localized paths for as-needed mode", () => {
    const routeConfig = useRouteConfig();

    expect(routeConfig.getPathname({ locale: "en", href: "about" })).toBe("/about");
    expect(routeConfig.getPathname({ locale: "de", href: "/about" })).toBe("/de/about");
    expect(routeConfig.getAllLocalizedPaths("/about")).toEqual([
      { locale: "en", path: "/about" },
      { locale: "de", path: "/de/about" },
      { locale: "uk", path: "/uk/about" },
    ]);
  });

  it("prefixes all locales in always mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const routeConfig = useRouteConfig();

    expect(routeConfig.getPathname({ locale: "en", href: "/about" })).toBe("/en/about");
    expect(routeConfig.getPathname({ locale: "de", href: "/" })).toBe("/de");
  });

  it("does not prefix locale in never mode", () => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    const routeConfig = useRouteConfig();

    expect(routeConfig.getPathname({ locale: "de", href: "/about" })).toBe("/about");
  });
});
