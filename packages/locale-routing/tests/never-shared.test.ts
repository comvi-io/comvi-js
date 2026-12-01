/**
 * `localePrefix: "never"` with `pathnames` (routing contract 5.10, 2.4 row 3a): everything an
 * adapter needs is in the core. The list `U` of the one unprefixed route table
 * (`unprefixedLocales`), passed to `validatePathnames` and `resolvePath`; the slug's locale on a
 * first visit without a cookie (`slugLocale` → `selectLocale`); the lookup order. Written as
 * the Nuxt adapter will call it (Next calls the same functions in `createMiddleware`).
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  finishUrl,
  pathOf,
  resolvePath,
  selectLocale,
  slugLocale,
  splitLocalePrefix,
  unprefixedLocales,
  validatePathnames,
  type LocaleDetectionSource,
  type PathnamesMap,
  type ResolvedLocaleDetection,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const NEVER = { defaultLocale: "en", localePrefix: "never" } as const;
const DETECTION: ResolvedLocaleDetection = {
  order: ["query", "cookie", "accept-language"],
  redirectOn: "root",
};

/** One request under `never`, the way an adapter answers it (design note D.1). */
function answer(
  map: PathnamesMap,
  path: string,
  sources: Partial<Record<LocaleDetectionSource, string>> = {},
  detection: ResolvedLocaleDetection | false = DETECTION,
) {
  const unprefixed = unprefixedLocales("never", LOCALES);
  validatePathnames(map, LOCALES, "@comvi/nuxt", { emptyRest: true, unprefixed });
  const c = compilePathnames(map, true)!;
  const { locale: prefix, rest } = splitLocalePrefix(path, LOCALES);
  const slug = prefix ? undefined : slugLocale(c, rest);
  const selected = selectLocale(
    { locales: LOCALES, defaultLocale: "en", localePrefix: "never", localeDetection: detection },
    path,
    (s) => sources[s],
    slug,
  );
  const r = resolvePath(c, rest, prefix ?? selected.locale, unprefixed, selected.locale);
  if (r && r.t === 2) return { status: prefix ? 404 : "bypass" };
  const page = r && r.t === 0 ? r : undefined;
  const want = finishUrl(NEVER, page ? pathOf(c, page, selected.locale)! : rest, selected.locale);
  return {
    status: want === path ? 200 : 307,
    location: want === path ? undefined : want,
    locale: selected.locale,
    via: selected.via,
    page: page && { key: page.key, captures: page.captures, via: page.via },
  };
}

describe("the shared unprefixed table under never (5.10)", () => {
  it("unprefixedLocales: every locale under never, none otherwise", () => {
    expect(unprefixedLocales("never", LOCALES)).toEqual(LOCALES);
    expect(unprefixedLocales("as-needed", LOCALES)).toBeUndefined();
    expect(unprefixedLocales("always", LOCALES)).toBeUndefined();
  });

  it("a first visit without a cookie: the slug's locale, before Accept-Language, also with detection off", () => {
    const map = { "/about": { de: "/info" } };
    expect(answer(map, "/info", { "accept-language": "fr" })).toMatchObject({
      status: 200,
      locale: "de",
      via: "detected",
      page: { key: "/about", via: 1 },
    });
    expect(answer(map, "/info", {}, false)).toMatchObject({ status: 200, locale: "de" });
    // a cookie is the user's choice and wins over the slug: one redirect to its URL
    expect(answer(map, "/info", { cookie: "en" })).toMatchObject({
      status: 307,
      location: "/about",
      locale: "en",
      page: { key: "/about", via: 3 },
    });
  });

  it("the lookup order: own records, displaced keys, the other locales' records (templates too), a foreign literal", () => {
    const map = {
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/about": { de: "/ueber", fr: "/a-propos" },
    };
    // own record
    expect(answer(map, "/artikel/x", { cookie: "de" })).toMatchObject({
      status: 200,
      page: { key: "/blog/[slug]", captures: { slug: "x" }, via: 1 },
    });
    // a key the locale displaces
    expect(answer(map, "/blog/x", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/artikel/x",
      page: { via: 2 },
    });
    // another locale's TEMPLATE on the shared table (row 3a), with a prefix too
    expect(answer(map, "/artikel/x", { cookie: "en" })).toMatchObject({
      status: 307,
      location: "/blog/x",
      page: { key: "/blog/[slug]", via: 3 },
    });
    expect(answer(map, "/en/artikel/x", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/blog/x",
      locale: "en",
    });
    // another locale's literal
    expect(answer(map, "/a-propos", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/ueber",
    });
  });

  it("a recognized prefix selects the locale the rest is read in and is removed", () => {
    expect(answer({ "/about": { de: "/ueber" } }, "/de/about")).toMatchObject({
      status: 307,
      location: "/ueber",
      locale: "de",
      via: "path",
    });
  });

  it("a page outside i18n: bypassed without a prefix, 404 with one; a locale `false` is an error", () => {
    const map = { "/admin": false, "/about": { de: "/ueber" } } as const;
    expect(answer(map, "/admin", { cookie: "de" })).toEqual({ status: "bypass" });
    expect(answer(map, "/de/admin")).toEqual({ status: 404 });
    expect(() => answer({ "/about": { de: false } }, "/about")).toThrow(
      expect.objectContaining({ code: "unprefixed_false" }),
    );
  });
});
