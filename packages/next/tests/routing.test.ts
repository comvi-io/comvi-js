import { describe, it, expect, vi } from "vitest";
import { defineRouting, createGetPathname, hasLocale } from "../src/routing/defineRouting";
import { stripLocalePrefix } from "../src/routing/utils";
import { getCanonicalPathname, linkHref, urlOf } from "./helpers/table";
import { getSlugLocale } from "../src/routing/engine";

// Both configs are immutable, so one instance of each serves every case.
const ROUTING_DE_ONLY = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: {
    "/about": {
      de: "/ueber-uns",
    },
  },
});

const ROUTING_BOTH = defineRouting({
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

describe("routing helpers", () => {
  it("creates localized pathnames with as-needed prefix", () => {
    const getPathname = createGetPathname(ROUTING_DE_ONLY);

    expect(getPathname({ locale: "en", href: "/about" })).toBe("/about");
    expect(getPathname({ locale: "de", href: "/about" })).toBe("/de/ueber-uns");
    expect(getPathname({ locale: "de", href: "/" })).toBe("/de");
  });

  it("keeps external hrefs intact and preserves query/hash", () => {
    expect(urlOf(ROUTING_DE_ONLY, "https://example.com/about", "de")).toBe(
      "https://example.com/about",
    );
    expect(urlOf(ROUTING_DE_ONLY, "HTTPS://example.com/about", "de")).toBe(
      "HTTPS://example.com/about",
    );
    // protocol-relative: no explicit origin, it leaves the site (the href rule): no URL
    expect(urlOf(ROUTING_DE_ONLY, "//cdn.example.com/app.js", "de")).toBe("");
    expect(urlOf(ROUTING_DE_ONLY, "/about?x=1#top", "de")).toBe("/de/ueber-uns?x=1#top");
    expect(urlOf(ROUTING_DE_ONLY, "#top", "de")).toBe("#top");
    expect(urlOf(ROUTING_DE_ONLY, "?tab=1", "de")).toBe("?tab=1");
  });

  it("strips locale prefixes from pathnames", () => {
    expect(stripLocalePrefix("/en/about", ["en", "de"])).toBe("/about");
    expect(stripLocalePrefix("/de", ["en", "de"])).toBe("/");
    expect(stripLocalePrefix("/about", ["en", "de"])).toBe("/about");
    expect(stripLocalePrefix("", ["en", "de"])).toBe("/");
    // Segment-based matching: `/ensemble` is not the `en` prefix.
    expect(stripLocalePrefix("/ensemble", ["en", "de"])).toBe("/ensemble");
    expect(stripLocalePrefix("/fr/about", ["en", "de"])).toBe("/fr/about");
    expect(stripLocalePrefix("/de/about/", ["en", "de"])).toBe("/about/");
  });

  it("prefixes a locale that is absent from routing.locales like any other", () => {
    // The href helper is a formatter, not a validator: an unknown locale gets no
    // slug mapping, but it is still prefixed rather than rejected or dropped.
    expect(urlOf(ROUTING_BOTH, "/about", "fr")).toBe("/fr/about");
    // 0.8: another locale's slug is a path like any other, prefixed as written (a link takes the key)
    expect(urlOf(ROUTING_BOTH, "/ueber-uns", "fr")).toBe("/fr/ueber-uns");
  });

  it("localizes href without routing config; a relative href goes as written", () => {
    expect(urlOf(undefined, "/about", "de")).toBe("/de/about");
    // 0.8: a relative href is the browser's to resolve against the current, localized URL
    expect(urlOf(undefined, "about", "de")).toBe("about");
    expect(urlOf(undefined, "/", "de")).toBe("/de");
    expect(urlOf(undefined, "#top", "de")).toBe("#top");
    expect(urlOf(undefined, "?tab=1", "de")).toBe("?tab=1");
  });

  it("localizes UrlObject pathnames and hands protocol URLs to Next unchanged", () => {
    expect(linkHref(ROUTING_DE_ONLY, { pathname: "/about", query: { x: "1" } }, "de")).toEqual({
      pathname: "/de/ueber-uns",
      query: { x: "1" },
    });

    expect(
      linkHref(
        ROUTING_DE_ONLY,
        { protocol: "https:", pathname: "/about", host: "example.com" },
        "de",
      ),
    ).toEqual({ protocol: "https:", pathname: "/about", host: "example.com" });
    expect(
      urlOf(ROUTING_DE_ONLY, { protocol: "https:", pathname: "/about", host: "example.com" }, "de"),
    ).toBe("https://example.com/about");
  });

  it("maps localized slugs back to canonical route keys", () => {
    expect(getCanonicalPathname("/about", ROUTING_BOTH, "de")).toBe("/about");
    expect(getCanonicalPathname("/about-us", ROUTING_BOTH, "en")).toBe("/about");
    expect(getCanonicalPathname("/ueber-uns", ROUTING_BOTH, "de")).toBe("/about");
  });

  it("0.8: a localized URL goes as written; a localized slug is prefixed as written", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(urlOf(ROUTING_BOTH, "/de/ueber-uns", "en")).toBe("/de/ueber-uns");
    expect(urlOf(ROUTING_BOTH, "/about-us", "de")).toBe("/de/about-us");
    expect(urlOf(ROUTING_BOTH, "/ueber-uns", "en")).toBe("/ueber-uns");
    expect(urlOf(ROUTING_BOTH, "/about", "en")).toBe("/about-us");
  });
  it("localizes a path whose segment contains a colon", () => {
    // Only a leading scheme makes an href external; a colon inside a segment
    // is an ordinary character.
    expect(urlOf(ROUTING_DE_ONLY, "/notes:2024", "de")).toBe("/de/notes:2024");
  });

  it("leaves a path that matches no configured route alone", () => {
    expect(getCanonicalPathname("/contact", ROUTING_DE_ONLY, "de")).toBe("/contact");
  });

  it("maps a localized slug back when only that locale is configured for it", () => {
    expect(getCanonicalPathname("/ueber-uns", ROUTING_DE_ONLY, "de")).toBe("/about");
  });

  it('an empty href is "no URL", not the root (lot D2 fix round S5; was the root)', () => {
    expect(urlOf(ROUTING_DE_ONLY, "", "de")).toBe("");
    expect(urlOf(undefined, "", "de")).toBe("");
    expect(linkHref(undefined, { pathname: "" }, "de")).toBe("");
  });

  it("resolves an empty pathname to the root route", () => {
    expect(getCanonicalPathname("", ROUTING_DE_ONLY, "de")).toBe("/");
  });

  it("maps a localized slug back without being told which locale to prefer", () => {
    expect(getCanonicalPathname("/ueber-uns", ROUTING_DE_ONLY)).toBe("/about");
  });

  it("rejects a localized slug that is another page's key (routing contract 2.2)", () => {
    expect(() =>
      defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        pathnames: { "/about": { de: "/ueber-uns" }, "/team": { de: "/about" } },
      }),
    ).toThrow('`pathnames["/team"]["de"]` ("/about") is the key of another page');
  });

  it("localizes a UrlObject; an object without a pathname keeps the current page (fix round N5)", () => {
    expect(linkHref(undefined, { pathname: "/about", query: { x: "1" } }, "de")).toEqual({
      pathname: "/de/about",
      query: { x: "1" },
    });
    // 0.8: a relative pathname is Next's to resolve
    expect(linkHref(undefined, { pathname: "about" }, "de")).toEqual({ pathname: "about" });
    expect(linkHref(undefined, { query: { x: "1" } }, "de")).toEqual({ query: { x: "1" } });
    expect(linkHref(ROUTING_DE_ONLY, { query: { x: "1" } }, "de")).toEqual({
      query: { x: "1" },
    });
  });

  /**
   * `stripLocalePrefix` preserves trailing slashes and never rewrites interior
   * bytes, so `/en/about/` strips to `/about/` and `/en//about` to `//about`.
   * Both used to miss the `pathnames` map entirely: the slug was silently
   * bypassed and, for a leading `//`, the locale prefix was applied twice.
   * The map lookup is slash-insensitive now; the OUTPUT still carries the
   * trailing slash the input had (which is where 0.4.1 differs — it dropped
   * the slash whenever a locale prefix happened to be stripped).
   */
  describe("cosmetic slashes do not bypass the pathnames map", () => {
    const NO_PATHNAMES = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    });

    it("maps a trailing-slash path to the localized slug and keeps the slash", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(urlOf(ROUTING_DE_ONLY, "/about/", "de")).toBe("/de/ueber-uns/");
      expect(urlOf(ROUTING_DE_ONLY, "/about/?x=1#top", "de")).toBe("/de/ueber-uns/?x=1#top");
      // 0.8: a localized URL goes as written
      expect(urlOf(ROUTING_DE_ONLY, "/de/ueber-uns/", "de")).toBe("/de/ueber-uns/");
      expect(urlOf(ROUTING_DE_ONLY, "/en/about/", "de")).toBe("/en/about/");
    });

    it("maps a path with a duplicated interior slash to the localized slug", () => {
      // protocol-relative: no explicit origin, it leaves the site (the href rule): no URL
      expect(urlOf(ROUTING_DE_ONLY, "//about", "de")).toBe("");
      expect(urlOf(ROUTING_DE_ONLY, "/about//", "de")).toBe("/de/ueber-uns/");
    });

    it("resolves a slash variant back to its canonical route key", () => {
      // What usePathname() returns for /de/ueber-uns/ and /de/about/.
      expect(getCanonicalPathname("/ueber-uns/", ROUTING_DE_ONLY, "de")).toBe("/about/");
      expect(getCanonicalPathname("/about/", ROUTING_DE_ONLY, "de")).toBe("/about/");
      expect(getCanonicalPathname("//about", ROUTING_DE_ONLY, "en")).toBe("/about");
    });

    it("localizes a UrlObject slash variant through the map", () => {
      expect(linkHref(ROUTING_DE_ONLY, { pathname: "/about/" }, "de")).toEqual({
        pathname: "/de/ueber-uns/",
      });
    });

    it("a UrlObject without an origin whose pathname starts with // → no URL", () => {
      // An object without protocol, host or hostname is never external: `//de/about` would be
      // the host `de` (an open redirect). It leaves the site: no URL (the href rule).
      expect(linkHref(ROUTING_DE_ONLY, { pathname: "//de/about" }, "de")).toBe("");
    });

    it("a string written // → no URL (no explicit origin)", () => {
      expect(urlOf(ROUTING_DE_ONLY, "//de/about", "de")).toBe("");
    });

    it("rejects a pathnames key or value that itself ends in a slash (2.2)", () => {
      // 0.7 matched such entries by trimming; the 0.8 grammar has no trailing
      // slash in the map, so the entry is an error that names it.
      const config = {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "always",
      } as const;
      expect(() =>
        defineRouting({ ...config, pathnames: { "/about/": { de: "/ueber-uns" } } }),
      ).toThrow('`pathnames["/about/"]` must not end with "/"');
      expect(() =>
        defineRouting({ ...config, pathnames: { "/about": { de: "/ueber-uns/" } } }),
      ).toThrow('`pathnames["/about"]["de"]` must not end with "/"');
    });

    it("never turns a same-origin path into a protocol-relative href", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      // 0.8: a localized URL goes as written; `/en//evil.com` is a path on this origin
      // (`new URL("/en//evil.com", origin)`), never stripped to `//evil.com`.
      expect(urlOf(NO_PATHNAMES, "/en//evil.com", "en")).toBe("/en//evil.com");
      expect(urlOf(NO_PATHNAMES, "//evil.com", "en")).toBe(""); // leaves the site: no URL
      // one that is not clean (a dot segment) is cleaned and prefixed, never read off its prefix
      expect(urlOf(NO_PATHNAMES, "/en/..//evil.com", "de")).toBe("/de/evil.com");
      const NEVER = defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "never",
      });
      expect(urlOf(NEVER, "/de/..//evil.com", "de")).toBe("/evil.com");
      expect(linkHref(NO_PATHNAMES, { pathname: "/..//evil.com" }, "en")).toEqual({
        pathname: "/evil.com",
      });
    });

    it("keeps the trailing slash when no pathnames map is configured", () => {
      // Nothing to look up, so only the slash rules apply: the trailing slash
      // survives, and a run of slashes left at the START after the locale
      // prefix is stripped collapses to one (the same run that would make
      // `/en//evil.com` protocol-relative). 0.4.1 collapsed everything.
      expect(urlOf(NO_PATHNAMES, "/about/", "de")).toBe("/de/about/");
      // protocol-relative, or read so by a browser (`/\\/`): leaves the site, no URL
      expect(urlOf(NO_PATHNAMES, "//about", "de")).toBe("");
      expect(urlOf(NO_PATHNAMES, "/\\/about", "de")).toBe("");
      expect(getCanonicalPathname("/about/", NO_PATHNAMES, "de")).toBe("/about/");
    });
  });

  it("recognizes configured locales and rejects the rest", () => {
    expect(hasLocale(["en", "de"], "de")).toBe(true);
    expect(hasLocale(["en", "de"], "fr")).toBe(false);
  });

  it.each([
    ["null (searchParams.get() without the parameter)", null],
    ["undefined (a param that is absent)", undefined],
  ])("hasLocale, %s → false", (_, locale) => {
    expect(hasLocale(["en", "de"], locale)).toBe(false);
  });

  it("warns when getPathname is asked for a locale outside the configured set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(ROUTING_DE_ONLY);

    expect(getPathname({ locale: "fr", href: "/about" })).toBe("/fr/about");

    expect(warn).toHaveBeenCalledWith(
      '[@comvi/next] getPathname: unknown locale "fr". Expected one of: en, de',
    );
  });

  it("does not warn for a configured locale", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(ROUTING_DE_ONLY);

    expect(getPathname({ locale: "de", href: "/about" })).toBe("/de/ueber-uns");

    expect(warn).not.toHaveBeenCalled();
  });
});

describe("defineRouting: the shared options schema", () => {
  it("normalizes, through the shared schema, to what the middleware gets from the raw input", async () => {
    const { normalizeRoutingOptions } = await import("@comvi/locale-routing");
    const { defineRouting } = await import("../src/routing/defineRouting");
    const input = { locales: ["en", "de"], defaultLocale: "en" } as const;

    expect(normalizeRoutingOptions(defineRouting(input))).toEqual(normalizeRoutingOptions(input));
  });

  it("names the shared default prefix mode and cookie, and normalizes nothing", async () => {
    const { DEFAULT_LOCALE_PREFIX } = await import("@comvi/locale-routing");
    const { defineRouting } = await import("../src/routing/defineRouting");

    const routing = defineRouting({ locales: ["en"], defaultLocale: "en" });

    expect(routing.localePrefix).toBe(DEFAULT_LOCALE_PREFIX);
    expect(routing.localeCookie).toBe("comvi_locale");
    // The name @comvi/core/plugins' detect() and persist() use: one cookie for both.
    const { LOCALE_KEY } = await import("@comvi/core/plugins");
    expect(routing.localeCookie).toBe(LOCALE_KEY);
  });
});

describe("getSlugLocale: the locale an unprefixed localized slug names", () => {
  const SHARED = defineRouting({
    locales: ["en", "de", "nl"],
    defaultLocale: "en",
    localePrefix: "never",
    pathnames: { "/about": { de: "/info", nl: "/info" } },
  });

  it("a slug that belongs to one locale names it", () => {
    expect(getSlugLocale("/ueber-uns", ROUTING_DE_ONLY)).toBe("de");
    expect(getSlugLocale("/about-us", ROUTING_BOTH)).toBe("en");
    expect(getSlugLocale("/ueber-uns", ROUTING_BOTH)).toBe("de");
  });

  it("a slug two locales share names none", () => {
    expect(getSlugLocale("/info", SHARED)).toBeUndefined();
  });

  it("a key, a path without a slug and the root name none", () => {
    expect(getSlugLocale("/about", ROUTING_DE_ONLY)).toBeUndefined();
    expect(getSlugLocale("/contact", ROUTING_DE_ONLY)).toBeUndefined();
    expect(getSlugLocale("/", ROUTING_DE_ONLY)).toBeUndefined();
  });

  it("ignores a trailing slash and doubled slashes, but not case or extra segments", () => {
    expect(getSlugLocale("/ueber-uns/", ROUTING_DE_ONLY)).toBe("de");
    expect(getSlugLocale("//ueber-uns", ROUTING_DE_ONLY)).toBe("de");
    expect(getSlugLocale("/Ueber-Uns", ROUTING_DE_ONLY)).toBeUndefined();
    expect(getSlugLocale("/ueber-uns/team", ROUTING_DE_ONLY)).toBeUndefined();
  });

  it("a locale outside the configured locales is a configuration error", () => {
    expect(() =>
      defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "never",
        pathnames: { "/about": { fr: "/a-propos" } as Record<string, string> },
      }),
    ).toThrow('`pathnames["/about"]["fr"]` names a locale that is not in `locales`');
  });
});

describe("getAlternates: canonical and hreflang for generateMetadata", () => {
  // Imported from the public entry, so the export itself is under test.
  const load = () => import("../src/index");

  const config = (localePrefix: "as-needed" | "always" | "never") =>
    defineRouting({
      locales: ["en", "uk", "de"],
      defaultLocale: "en",
      localePrefix,
      pathnames: { "/about": { uk: "/pro-nas", de: "/ueber-uns" } },
    });

  describe("as-needed", () => {
    const routing = config("as-needed");
    const languages = { en: "/admin", uk: "/uk/admin", de: "/de/admin", "x-default": "/admin" };

    it("a non-default locale: its prefixed path is canonical, x-default is the default's", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "uk", href: "/admin" })).toStrictEqual({
        canonical: "/uk/admin",
        languages,
      });
    });

    it("the default locale: the unprefixed path is canonical, the languages are the same", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "en", href: "/admin" })).toStrictEqual({
        canonical: "/admin",
        languages,
      });
    });

    it("the root: a non-default locale gets /{locale} with no trailing slash", async () => {
      const { getAlternates } = await load();
      const rootLanguages = { en: "/", uk: "/uk", de: "/de", "x-default": "/" };
      expect(getAlternates(routing, { locale: "uk", href: "/" })).toStrictEqual({
        canonical: "/uk",
        languages: rootLanguages,
      });
      expect(getAlternates(routing, { locale: "en", href: "/" })).toStrictEqual({
        canonical: "/",
        languages: rootLanguages,
      });
    });

    it("pathnames: every locale gets its own slug, the default keeps the canonical key", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/about" })).toStrictEqual({
        canonical: "/de/ueber-uns",
        languages: { en: "/about", uk: "/uk/pro-nas", de: "/de/ueber-uns", "x-default": "/about" },
      });
    });
  });

  describe("always", () => {
    const routing = config("always");
    const languages = {
      en: "/en/admin",
      uk: "/uk/admin",
      de: "/de/admin",
      "x-default": "/en/admin",
    };

    it("a non-default locale", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "uk", href: "/admin" })).toStrictEqual({
        canonical: "/uk/admin",
        languages,
      });
    });

    it("the default locale is prefixed too, and so is x-default", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "en", href: "/admin" })).toStrictEqual({
        canonical: "/en/admin",
        languages,
      });
    });

    it("the root", async () => {
      const { getAlternates } = await load();
      const rootLanguages = { en: "/en", uk: "/uk", de: "/de", "x-default": "/en" };
      expect(getAlternates(routing, { locale: "en", href: "/" })).toStrictEqual({
        canonical: "/en",
        languages: rootLanguages,
      });
      expect(getAlternates(routing, { locale: "de", href: "/" })).toStrictEqual({
        canonical: "/de",
        languages: rootLanguages,
      });
    });

    it("pathnames", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "uk", href: "/about" })).toStrictEqual({
        canonical: "/uk/pro-nas",
        languages: {
          en: "/en/about",
          uk: "/uk/pro-nas",
          de: "/de/ueber-uns",
          "x-default": "/en/about",
        },
      });
    });
  });

  describe("never: a URL may serve several locales, so there is a canonical and no hreflang", () => {
    const routing = config("never");

    it("a nested path, default and non-default locale", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "uk", href: "/admin" })).toStrictEqual({
        canonical: "/admin",
      });
      expect(getAlternates(routing, { locale: "en", href: "/admin" })).toStrictEqual({
        canonical: "/admin",
      });
    });

    it("the root, default and non-default locale", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/" })).toStrictEqual({ canonical: "/" });
      expect(getAlternates(routing, { locale: "en", href: "/" })).toStrictEqual({ canonical: "/" });
    });

    it("pathnames still pick the locale's slug", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/about" })).toStrictEqual({
        canonical: "/ueber-uns",
      });
    });
  });

  it("returns, for every locale, exactly what getPathname returns", async () => {
    const { getAlternates, createGetPathname } = await load();
    for (const mode of ["as-needed", "always"] as const) {
      const routing = config(mode);
      const getPathname = createGetPathname(routing);
      for (const href of ["/", "/admin", "/about", "/about/"]) {
        const { canonical, languages } = getAlternates(routing, { locale: "uk", href });
        expect(canonical).toBe(getPathname({ locale: "uk", href }));
        for (const locale of routing.locales) {
          expect(languages?.[locale]).toBe(getPathname({ locale, href }));
        }
        expect(languages?.["x-default"]).toBe(getPathname({ locale: "en", href }));
      }
    }
  });

  // `href` is a concrete path the map reads like a link's (lot B-Next item 4): a leading
  // locale code is stripped; the query and the hash are dropped (the SEO operation of the
  // core's URL generator, design note A.3 stage 7); a slug of exactly one page is that page.
  describe("an href that is not a pathnames key", () => {
    const routing = config("as-needed");

    it("the query and the hash are dropped from every URL, and the key is still found", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/admin?tab=1#top" })).toStrictEqual({
        canonical: "/de/admin",
        languages: { en: "/admin", uk: "/uk/admin", de: "/de/admin", "x-default": "/admin" },
      });
      expect(getAlternates(routing, { locale: "de", href: "/about?tab=1" }).canonical).toBe(
        "/de/ueber-uns",
      );
    });

    it("a leading locale code is stripped, as in a link (fix round N4)", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/uk/admin" })).toStrictEqual(
        getAlternates(routing, { locale: "de", href: "/admin" }),
      );
    });

    it("a localized slug of one page is that page, as in a link", async () => {
      const { getAlternates } = await load();
      expect(getAlternates(routing, { locale: "de", href: "/ueber-uns" })).toStrictEqual(
        getAlternates(routing, { locale: "de", href: "/about" }),
      );
    });
  });

  it("an unknown locale: warns like getPathname, does not throw, lists the configured locales", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getAlternates, createGetPathname } = await load();
    const routing = config("as-needed");

    const alternates = getAlternates(routing, { locale: "fr", href: "/admin" });

    expect(alternates).toStrictEqual({
      canonical: createGetPathname(routing)({ locale: "fr", href: "/admin" }),
      languages: { en: "/admin", uk: "/uk/admin", de: "/de/admin", "x-default": "/admin" },
    });
    expect(alternates.canonical).toBe("/fr/admin");
    expect(warn).toHaveBeenCalledWith(
      '[@comvi/next] getAlternates: unknown locale "fr". Expected one of: en, uk, de',
    );
    warn.mockRestore();
  });

  it("does not warn for a configured locale", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getAlternates } = await load();

    getAlternates(config("always"), { locale: "de", href: "/admin" });

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
