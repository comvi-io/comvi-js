/**
 * `selectLocale` names how it chose (design note B.0 H2), takes a predicate a candidate
 * must pass (`ok`, C1's reselection) and a narrower set of locales (`scope`, D1), and the
 * prefix parse is one seam (H1).
 */
import { describe, expect, it } from "vitest";
import {
  normalizeRoutingOptions,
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
