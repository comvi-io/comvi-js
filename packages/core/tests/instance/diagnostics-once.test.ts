/**
 * Read diagnostics once per instance (owner 29.11, lot K1 D1–D8): `missing_key`,
 * `missing_param` and `syntax` reach `onError` once per (code, locale, ns, key, param) per
 * instance until a catalog of that namespace changes; `load_failed` and `invalid_locale` stay
 * events. Counted in calls, never in time.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { I18nError } from "../../src/errors";
import { createI18n } from "../../src/instance";
import { core } from "../../src/internal";
import { flush, make, manualLoader } from "./helpers";

const codes = (errors: I18nError[]) =>
  errors.map((e) => [e.code, e.locale, e.ns, e.key, e.param].filter((x) => x !== undefined));

describe("once per instance (D1)", () => {
  it("missing_key, missing_param and syntax are reported once however often the key renders", () => {
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { p: "{name}", s: "{x, number}" } },
    });
    for (let k = 0; k < 5; k++) {
      i18n.t("gone");
      i18n.t("p");
      i18n.t("s");
    }
    expect(codes(errors)).toEqual([
      ["missing_key", "en", "default", "gone"],
      ["missing_param", "en", "default", "p", "name"],
      ["syntax", "en", "default", "s"],
    ]);
  });

  it("two missing parameters of one message are two events; another locale or namespace is another one", () => {
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { m: "{name} {count}" }, de: { m: "{name}" } },
      catalogs: { shop: { en: { m: "{name}" } } },
    });
    for (let k = 0; k < 3; k++) {
      i18n.t("m");
      i18n.t("m", { locale: "de" });
      i18n.ns("shop")("m");
      i18n.t("nope", { ns: "shop" });
      i18n.t("nope");
    }
    expect(codes(errors)).toEqual([
      ["missing_param", "en", "default", "m", "name"],
      ["missing_param", "en", "default", "m", "count"],
      ["missing_param", "de", "default", "m", "name"],
      ["missing_param", "en", "shop", "m", "name"],
      ["missing_key", "en", "shop", "nope"],
      ["missing_key", "en", "default", "nope"],
    ]);
  });

  it("missing_param and syntax from the renderer carry the namespace (D5), through a binding's joiner too", () => {
    const { i18n, errors } = make({
      locale: "en",
      catalogs: { shop: { en: { p: "<b>{name}</b>", s: "{x, date}" } } },
    });
    const shop = i18n.ns("shop");
    shop("p");
    shop("s");
    expect(codes(errors)).toEqual([
      ["missing_param", "en", "shop", "p", "name"],
      ["syntax", "en", "shop", "s"],
    ]);
    // A binding's render with its joiner: the same identity as `shop("p")`, not reported again;
    // a message of another namespace through the same joiner names its own.
    const join = (c: unknown[]) => c;
    core(i18n).tr(core(i18n).s(), "p", { b: (c: unknown) => c }, "shop", join);
    i18n.add("en", { q: "<b>{v}</b>" });
    core(i18n).tr(core(i18n).s(), "q", { b: (c: unknown) => c }, "default", join);
    expect(codes(errors)).toEqual([
      ["missing_param", "en", "shop", "p", "name"],
      ["syntax", "en", "shop", "s"],
      ["missing_param", "en", "default", "q", "v"],
    ]);
  });

  it("a nested t() inside a tag handler reports its own namespace, and the outer message keeps its own", () => {
    const { i18n, errors } = make({
      locale: "en",
      catalogs: {
        default: { en: { outer: "<b>x</b> {after}" } },
        shop: { en: { inner: "{deep}" } },
      },
    });
    i18n.t("outer", { b: () => i18n.ns("shop")("inner") });
    expect(codes(errors)).toEqual([
      ["missing_param", "en", "shop", "inner", "deep"],
      ["missing_param", "en", "default", "outer", "after"],
    ]);
  });

  it("each instance keeps its own memory (D4): a second instance reports again", () => {
    const errors: I18nError[] = [];
    for (let k = 0; k < 2; k++) {
      const i18n = createI18n({
        locale: "en",
        messages: { en: { p: "{x}" } },
        onError: (e) => errors.push(e),
      });
      i18n.t("gone");
      i18n.t("gone");
      i18n.t("p");
      i18n.t("p");
    }
    expect(errors.map((e) => e.code)).toEqual([
      "missing_key",
      "missing_param",
      "missing_key",
      "missing_param",
    ]);
  });

  it("a report counts even when the handler threw (D6)", () => {
    vi.useFakeTimers();
    try {
      const onError = vi.fn(() => {
        throw new Error("reporter");
      });
      const i18n = createI18n({ locale: "en", messages: { en: { p: "{x}" } }, onError });
      expect([i18n.t("gone"), i18n.t("gone"), i18n.t("p"), i18n.t("p")]).toEqual([
        "gone",
        "gone",
        "{x}",
        "{x}",
      ]);
      expect(onError).toHaveBeenCalledTimes(2);
      expect(() => vi.runAllTimers()).toThrow("reporter");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a catalog change re-arms (D2)", () => {
  it("add() to the namespace re-arms its diagnostics, even with the same contents; another namespace re-arms nothing", () => {
    const { i18n, errors } = make({
      locale: "de",
      fallbackLocale: "en",
      messages: { de: { p: "{x}" }, en: {} },
      catalogs: { shop: { en: {} } },
    });
    const read = () => {
      i18n.t("gone");
      i18n.t("p");
    };
    read();
    expect(errors).toHaveLength(2);
    i18n.add("en", { other: "x" }, "shop");
    read();
    expect(errors).toHaveLength(2);
    // A catalog of the FALLBACK chain of the namespace changed: both are reported again.
    i18n.add("en", { other: "x" });
    read();
    expect(codes(errors).slice(2)).toEqual([
      ["missing_key", "de", "default", "gone"],
      ["missing_param", "de", "default", "p", "x"],
    ]);
    read();
    expect(errors).toHaveLength(4);
  });

  it("a load landing re-arms the diagnostics of its namespace", async () => {
    const { load, answer } = manualLoader();
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { p: "{x}" } },
      loader: load,
      namespaces: ["default"],
    });
    i18n.t("p");
    i18n.t("p");
    expect(errors).toHaveLength(1);
    const l = i18n.load("shop");
    i18n.t("p");
    await answer("en:shop", { a: "A" });
    await l;
    i18n.t("p");
    // shop is another namespace: nothing re-armed.
    expect(errors).toHaveLength(1);
    void i18n.setLocale("de");
    await answer("de:default", { p: "{x}" });
    // de:default landed: the namespace's diagnostics are armed again, de's is new anyway.
    i18n.t("p", { locale: "en" });
    expect(codes(errors).slice(1)).toEqual([["missing_param", "en", "default", "p", "x"]]);
  });

  it("a server handover of the pair re-arms", () => {
    const { i18n, errors } = make({ locale: "en", messages: { en: { p: "{x}" } } });
    i18n.t("p");
    core(i18n).f("en", "default", { p: "{x}", q: "y" });
    i18n.t("p");
    i18n.t("p");
    expect(errors).toHaveLength(2);
  });

  it("the development fallback warning re-arms the same way (D7)", () => {
    const warn: MockInstance = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { i18n } = make({
      locale: "de",
      fallbackLocale: "en",
      messages: { de: {}, en: { b: "en" } },
      catalogs: { shop: { de: {} } },
    });
    i18n.t("b");
    i18n.t("b");
    i18n.add("de", { x: "y" }, "shop");
    i18n.t("b");
    expect(warn).toHaveBeenCalledTimes(1);
    i18n.add("de", { x: "y" });
    i18n.t("b");
    i18n.t("b");
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe("events stay events (D3)", () => {
  it("load_failed: an explicit retry that fails again is reported again", async () => {
    const { load, fail } = manualLoader();
    const { i18n, errors } = make({ locale: "en", loader: load, namespaces: [] });
    const a = i18n.load("shop");
    await fail("en:shop");
    await a;
    const b = i18n.load("shop");
    await fail("en:shop");
    await b;
    expect(codes(errors)).toEqual([
      ["load_failed", "en", "shop"],
      ["load_failed", "en", "shop"],
    ]);
  });

  it("invalid_locale: each refused switch is reported", async () => {
    const { i18n, errors } = make({ locale: "en" });
    await i18n.setLocale("!!");
    await i18n.setLocale("!!");
    await flush();
    expect(codes(errors)).toEqual([
      ["invalid_locale", "!!"],
      ["invalid_locale", "!!"],
    ]);
  });
});

describe("the default reporter prints what the instance reports (D4)", () => {
  let error: MockInstance;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => error.mockRestore());

  it("a second instance (a second server request) prints its missing key again", () => {
    for (let k = 0; k < 2; k++) {
      const i18n = createI18n({ locale: "en", messages: { en: {} } });
      i18n.t("gone");
      i18n.t("gone");
    }
    expect(error.mock.calls).toEqual([
      ['[@comvi/core] missing_key "gone" (en)'],
      ['[@comvi/core] missing_key "gone" (en)'],
    ]);
  });
});
