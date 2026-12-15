/**
 * A successful fallback is not an error (owner 27.11, lot K1 F1–F6): `onError` never hears
 * of it; a development build warns once per (locale, namespace, key) when a key the locale's
 * own chain has a settled catalog for is taken from a CONFIGURED fallback locale.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createI18n } from "../../src/instance";
import { state, translate, view } from "../../src/internal";
import { make, manualLoader } from "./helpers";

let warn: MockInstance;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const lines = () => warn.mock.calls.map((c) => c[0] as string);

describe("fallback is no onError code (F1)", () => {
  it("a key a fallback locale answers reaches no onError", () => {
    const { i18n, errors } = make({
      locale: "pt-BR",
      fallbackLocale: "en",
      messages: { "pt-BR": { a: "pt" }, en: { b: "en" } },
    });
    expect(i18n.t("b")).toBe("en");
    expect(errors).toEqual([]);
  });
});

describe("development fallback warning (F2)", () => {
  const messages = { "pt-BR": { a: "pt-BR" }, pt: { p: "pt" }, en: { b: "en", c: "en" } };

  it("warns once per (locale, namespace, key) when a fallback locale answers, with a custom onError too", () => {
    const { i18n, errors } = make({ locale: "pt-BR", fallbackLocale: "en", messages });
    expect([i18n.t("b"), i18n.t("b"), i18n.t("b")]).toEqual(["en", "en", "en"]);
    expect(lines()).toEqual([
      '[@comvi/core] "b" has no translation in "pt-BR" (namespace "default"); rendered from "en"',
    ]);
    i18n.t("c");
    expect(warn).toHaveBeenCalledTimes(2);
    expect(errors).toEqual([]);
  });

  it("the default reporter instance warns too", () => {
    const i18n = createI18n({ locale: "pt-BR", fallbackLocale: "en", messages });
    i18n.t("b");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("the locale's own parent is not a fallback", () => {
    const { i18n } = make({ locale: "pt-BR", fallbackLocale: "en", messages });
    expect(i18n.t("p")).toBe("pt");
    expect(i18n.t("a")).toBe("pt-BR");
    expect(warn).not.toHaveBeenCalled();
  });

  it("a fallback locale's parent counts as the fallback", () => {
    const { i18n } = make({
      locale: "de",
      fallbackLocale: "en-GB",
      messages: { de: {}, en: { b: "en" } },
    });
    expect(i18n.t("b")).toBe("en");
    expect(lines()).toEqual([expect.stringContaining('rendered from "en"')]);
  });

  it("a locale with no catalog of the namespace gives no line", () => {
    const { i18n } = make({ locale: "de", fallbackLocale: "en", messages: { en: { b: "en" } } });
    expect(i18n.t("b")).toBe("en");
    expect(warn).not.toHaveBeenCalled();
  });

  it("no line while a pair of the locale's own chain is loading, nor after its load failed with nothing in place", async () => {
    const { load, answer, fail } = manualLoader();
    const { i18n } = make({
      locale: "pt-BR",
      fallbackLocale: "en",
      messages: { en: { b: "en" } },
      loader: load,
    });
    // pt-BR and pt requested; nothing of the own chain in place.
    expect(i18n.t("b")).toBe("en");
    await answer("pt-BR:default", { a: "x" });
    // pt-BR in place, pt still loading.
    expect(i18n.t("b")).toBe("en");
    expect(warn).not.toHaveBeenCalled();
    await fail("pt:default");
    // Own chain settled (pt-BR in place, pt failed): the fallback is now a known one.
    expect(i18n.t("b")).toBe("en");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("a failed own load with nothing in place gives no line", async () => {
    const { load, fail, answer } = manualLoader();
    const { i18n } = make({ locale: "de", fallbackLocale: "en", loader: load });
    await fail("de:default");
    await answer("en:default", { b: "en" });
    expect(i18n.t("b")).toBe("en");
    expect(warn).not.toHaveBeenCalled();
  });

  it("has() never warns", () => {
    const { i18n } = make({ locale: "pt-BR", fallbackLocale: "en", messages });
    expect(i18n.has("b")).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("t(k, { locale }) judges the chain of the passed locale", () => {
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "en",
      messages: { en: { b: "en" }, de: { x: "de" } },
    });
    expect(i18n.t("b")).toBe("en");
    expect(warn).not.toHaveBeenCalled();
    expect(i18n.t("b", { locale: "de" })).toBe("en");
    expect(lines()).toEqual([expect.stringContaining('"b" has no translation in "de"')]);
    // A locale with no catalog of its own: no fallback line, only the per-call locale warning.
    expect(i18n.t("b", { locale: "fr" })).toBe("en");
    expect(lines().slice(1)).toEqual([expect.stringContaining('with the locale "fr"')]);
  });

  it("is kept per instance: a second instance warns again", () => {
    for (let k = 0; k < 2; k++) {
      const { i18n } = make({ locale: "pt-BR", fallbackLocale: "en", messages });
      i18n.t("b");
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("F5: an empty string in the locale's catalog takes the fallback locale (and warns)", () => {
    const { i18n, errors } = make({
      locale: "de",
      fallbackLocale: "en",
      messages: { de: { b: "" }, en: { b: "en" } },
    });
    expect(i18n.t("b")).toBe("en");
    expect(i18n.has("b", { fallback: false })).toBe(false);
    expect(errors).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("a render-local view (a handover before its commit, a server render) — review item 5", () => {
  it("a pair the view carries as failed (null) is settled: the fallback warning and missing_key are not suppressed by its live flight", () => {
    const { load } = manualLoader();
    const { i18n, errors } = make({
      locale: "de-AT",
      fallbackLocale: "en",
      catalogs: { default: { de: {}, en: { k: "English" } } },
      loader: load,
    });
    // de-AT is in flight on the instance; the server's payload says it failed.
    expect(load.mock.calls.map(([l]) => l)).toEqual(["de-AT"]);
    const v = view(i18n, state(i18n), { default: { "de-AT": null } });
    expect(translate(i18n, v, "k")).toBe("English");
    expect(translate(i18n, v, "gone")).toBe("gone");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(errors.map((e) => `${e.code} ${e.locale} ${e.key}`)).toEqual(["missing_key de-AT gone"]);
  });
});
