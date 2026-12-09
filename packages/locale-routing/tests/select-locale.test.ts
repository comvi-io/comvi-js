/**
 * `selectLocale` names how it chose (design note B.0 H2), takes a predicate a candidate
 * must pass (`ok`, C1's reselection) and a narrower set of locales (`scope`, D1), and the
 * prefix parse is one seam (H1).
 */
import { describe, expect, it } from "vitest";
import {
  normalizeRoutingOptions,
  resolveAcceptLanguage,
  selectLocale,
  splitLocalePrefix,
  type LocaleDetectionSource,
} from "../src/index";

const config = (localePrefix: "always" | "as-needed" | "never" = "as-needed") =>
  normalizeRoutingOptions({
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    localePrefix,
    localeDetection: { queryParam: "lang" },
  });

const reading =
  (answers: Partial<Record<LocaleDetectionSource, string>>) => (source: LocaleDetectionSource) =>
    answers[source];

describe("selectLocale: via", () => {
  it("path, detected, implied, default", () => {
    expect(selectLocale(config(), "/de/x", reading({ cookie: "fr" }))).toEqual({
      locale: "de",
      via: "path",
    });
    expect(selectLocale(config(), "/", reading({ cookie: "fr" }))).toEqual({
      locale: "fr",
      via: "detected",
    });
    expect(selectLocale(config(), "/x", reading({ cookie: "fr" }))).toEqual({
      locale: "en",
      via: "implied",
    });
    expect(selectLocale(config(), "/", reading({}))).toEqual({ locale: "en", via: "default" });
    expect(selectLocale(config("never"), "/x", reading({}), "de")).toEqual({
      locale: "de",
      via: "detected",
    });
  });

  it("an answer outside the locales is the default, not implied", () => {
    expect(selectLocale(config(), "/x", reading({ query: "zz" }))).toEqual({
      locale: "en",
      via: "default",
    });
  });
});

describe("selectLocale: ok and scope", () => {
  it("a candidate that fails `ok` is skipped and the next source answers", () => {
    const answers = reading({ query: "de", cookie: "fr" });
    expect(selectLocale(config(), "/", answers, undefined, { ok: (l) => l !== "de" })).toEqual({
      locale: "fr",
      via: "detected",
    });
    expect(selectLocale(config("never"), "/x", reading({}), "de", { ok: () => false })).toEqual({
      locale: "en",
      via: "default",
    });
  });

  it("the prefix is never checked against `ok`", () => {
    expect(selectLocale(config(), "/de/x", reading({}), undefined, { ok: () => false })).toEqual({
      locale: "de",
      via: "path",
    });
  });

  it("`scope` replaces the candidate locales and the default", () => {
    const scope = { defaultLocale: "fr", locales: ["fr", "de"] };
    expect(selectLocale(config(), "/", reading({ cookie: "en" }), undefined, { scope })).toEqual({
      locale: "fr",
      via: "default",
    });
    expect(selectLocale(config(), "/", reading({ cookie: "de" }), undefined, { scope })).toEqual({
      locale: "de",
      via: "detected",
    });
  });
});

describe("splitLocalePrefix: the one prefix parse (H1)", () => {
  const locales = ["en", "de"];
  it.each([
    ["/de/about", { locale: "de", rest: "/about" }],
    ["/de", { locale: "de", rest: "/" }],
    ["/de/", { locale: "de", rest: "/" }],
    ["/de/about/", { locale: "de", rest: "/about/" }],
    ["/ensemble", { rest: "/ensemble" }],
    ["//de/about", { rest: "//de/about" }],
    ["about", { rest: "/about" }],
    ["", { rest: "/" }],
  ])("%s", (path, expected) => {
    expect(splitLocalePrefix(path, locales)).toEqual(expected);
  });
});

describe("selectLocale: a multi-candidate source matches the locales that pass `ok` (X1)", () => {
  const cfg = normalizeRoutingOptions({
    locales: ["en", "de", "uk"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    localeDetection: { redirectOn: "all" },
  });
  /** An adapter's reader: Accept-Language matched against the candidates it is given. */
  const header =
    (value: string) =>
    (source: LocaleDetectionSource, candidates: readonly string[] = cfg.locales) =>
      source === "accept-language" ? resolveAcceptLanguage(value, candidates) : undefined;

  it('{ en: false } with "en,de;q=0.5": de, not the default', () => {
    const ok = (l: string) => l !== "en";
    expect(selectLocale(cfg, "/only", header("en,de;q=0.5"), undefined, { ok })).toEqual({
      locale: "de",
      via: "detected",
    });
  });

  it('{ de: false } with "de,uk;q=0.5": uk, not en', () => {
    const ok = (l: string) => l !== "de";
    expect(selectLocale(cfg, "/only", header("de,uk;q=0.5"), undefined, { ok })).toEqual({
      locale: "uk",
      via: "detected",
    });
  });

  it("without ok the reader is given every locale (the first selection unchanged)", () => {
    expect(selectLocale(cfg, "/only", header("de,uk;q=0.5"))).toEqual({
      locale: "de",
      via: "detected",
    });
  });
});

describe("selectLocale: a history traversal (`traversal`) to an unprefixed URL", () => {
  const withRedirectOn = (
    localePrefix: "always" | "as-needed" | "never" | "prefix-and-default",
    redirectOn: "root" | "all" = "root",
  ) =>
    normalizeRoutingOptions({
      locales: ["en", "de", "fr"],
      defaultLocale: "en",
      localePrefix,
      localeDetection: { queryParam: "lang", redirectOn },
    });
  const cookieDe = reading({ cookie: "de" });

  it.each([
    ["as-needed, `/`", withRedirectOn("as-needed"), "/"],
    ['as-needed with redirectOn "all", `/`', withRedirectOn("as-needed", "all"), "/"],
    ['as-needed with redirectOn "all", `/x`', withRedirectOn("as-needed", "all"), "/x"],
    ["prefix-and-default, `/`", withRedirectOn("prefix-and-default"), "/"],
  ])("%s with the cookie de → the default locale, implied", (_name, cfg, path) => {
    const selected = selectLocale(cfg, path, cookieDe, undefined, { traversal: true });

    expect(selected).toEqual({ locale: "en", via: "implied" });
  });

  it("as-needed, `/` with the cookie de and no traversal (a link) → de, detected", () => {
    const selected = selectLocale(withRedirectOn("as-needed"), "/", cookieDe);

    expect(selected).toEqual({ locale: "de", via: "detected" });
  });

  it('as-needed with redirectOn "all", `/x` with the cookie de and traversal false → de, detected', () => {
    const selected = selectLocale(withRedirectOn("as-needed", "all"), "/x", cookieDe, undefined, {
      traversal: false,
    });

    expect(selected).toEqual({ locale: "de", via: "detected" });
  });

  it("as-needed, `/` in a traversal with ?lang=fr → the default locale, implied: the entry showed it", () => {
    const selected = selectLocale(
      withRedirectOn("as-needed"),
      "/",
      reading({ query: "fr", cookie: "de" }),
      undefined,
      { traversal: true },
    );

    expect(selected).toEqual({ locale: "en", via: "implied" });
  });

  it("as-needed, `/x` in a traversal with ?lang=fr → the default locale, implied", () => {
    const selected = selectLocale(
      withRedirectOn("as-needed"),
      "/x",
      reading({ query: "fr" }),
      undefined,
      { traversal: true },
    );

    expect(selected).toEqual({ locale: "en", via: "implied" });
  });

  it("as-needed, a prefixed `/de/x` in a traversal → de, path", () => {
    const selected = selectLocale(withRedirectOn("as-needed"), "/de/x", reading({}), undefined, {
      traversal: true,
    });

    expect(selected).toEqual({ locale: "de", via: "path" });
  });

  it.each([
    ["always", withRedirectOn("always")],
    ["never", withRedirectOn("never")],
  ])("%s, `/` in a traversal with the cookie de → de, detected (unaffected)", (_name, cfg) => {
    const selected = selectLocale(cfg, "/", cookieDe, undefined, { traversal: true });

    expect(selected).toEqual({ locale: "de", via: "detected" });
  });

  it("a request that is not a page (`pathname` undefined) in a traversal → the cookie, detected", () => {
    const selected = selectLocale(withRedirectOn("as-needed"), undefined, cookieDe, undefined, {
      traversal: true,
    });

    expect(selected).toEqual({ locale: "de", via: "detected" });
  });
});
