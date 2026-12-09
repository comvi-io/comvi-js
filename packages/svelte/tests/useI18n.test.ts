import { flushSync, mount } from "svelte";
import { describe, expect, it } from "vitest";
import * as api from "../src";
import { useI18n } from "../src";
import Derived from "./fixtures/Derived.svelte";
import Probe from "./fixtures/Probe.svelte";
import { make, manualLoader, mountWith, settle } from "./helpers";

/** Runs `f` while a component initialises, under `setI18n(i18n)`; returns what it returned. */
const during = <R>(i18n: api.I18n, f: () => R): R => {
  let r: R;
  mountWith(i18n, () => void (r = f()));
  return r!;
};

describe("the package", () => {
  it("exports exactly the 0.8 surface", () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        "T",
        "createI18n",
        "handover",
        "applyHandover",
        "setI18n",
        "useI18n",
        // core's, re-exported: an app imports one package
        "negotiate",
        "cdn",
        "api",
        "createCatalogStore",
        "detect",
        "persist",
        "devtools",
        "formatNumber",
        "formatCurrency",
        "formatDate",
        "formatDateRange",
        "formatRelativeTime",
        "formatList",
        "displayName",
      ].sort(),
    );
  });

  it("useI18n() returns the ten members of every binding; without setI18n it throws", () => {
    const { i18n } = make({ locale: "ar", messages: { ar: {} } });
    const r = during(i18n, () => useI18n());
    expect(Object.keys(r).sort()).toEqual(
      [
        "T",
        "dir",
        "has",
        "i18n",
        "isFallback",
        "isFetching",
        "isLoading",
        "isReady",
        "locale",
        "setLocale",
        "t",
      ].sort(),
    );
    expect([r.locale, r.dir, r.i18n]).toEqual(["ar", "rtl", i18n]);
    const target = document.createElement("div");
    expect(() => mount((() => void useI18n()) as never, { target })).toThrow(
      /\[@comvi\/svelte\] no setI18n/,
    );
  });

  it("the members read the instance's published state on each read", async () => {
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } },
    });
    const r = during(i18n, () => useI18n());
    expect([r.locale, r.t("hi" as never)]).toEqual(["en", "Hi"]);
    await i18n.setLocale("de");
    expect([r.locale, r.t("hi" as never)]).toEqual(["de", "Hallo"]);
  });

  it("useI18n().setLocale switches the text on screen", async () => {
    const l = manualLoader({ "de:default": { hi: "Hallo" } });
    const { i18n } = make({ locale: "en", messages: { en: { hi: "Hi" } }, loader: l.load });
    const out: { u?: api.UseI18n } = {};
    const w = mountWith(i18n, Probe, { k: "hi", out });
    expect(w.text()).toBe("Hi");
    const sw = out.u!.setLocale("de");
    expect(l.requested).toEqual(["de:default"]);
    await l.answer("de:default");
    await expect(sw).resolves.toBeUndefined();
    await settle();
    expect(out.u!.locale).toBe("de");
    expect(w.text()).toBe("Hallo");
  });

  it("useI18n().setLocale resolves with an Error when the loader rejects, and the locale stays", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: { hi: "Hi" } }, loader: l.load });
    const out: { u?: api.UseI18n } = {};
    const w = mountWith(i18n, Probe, { k: "hi", out });
    const sw = out.u!.setLocale("de");
    expect(l.requested).toEqual(["de:default"]);
    await l.fail("de:default");
    await expect(sw).resolves.toBeInstanceOf(Error);
    await settle();
    expect(out.u!.locale).toBe("en");
    expect(w.text()).toBe("Hi");
  });

  it("the same bound <T> for every caller of a namespace; a namespace called constructor gets its own", () => {
    const { i18n } = make({ locale: "en", messages: { en: {} }, onError() {} });
    const [a, b, c, d] = during(i18n, () => [
      useI18n("shop").T,
      useI18n("shop").T,
      useI18n("cart").T,
      useI18n("constructor").T,
    ]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(typeof d).toBe("function");
    expect(d).not.toBe(Object);
  });
});

describe("t()", () => {
  it("is plain text: a handler's output is joined to one string", () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: { terms: "Read <link>the <b>new</b> terms</link>.", plain: "x" } },
      onError() {},
    });
    const t = during(i18n, () => useI18n().t) as (k: string, p?: object) => unknown;
    expect(t("terms", { link: (c: string) => `[${c}]` })).toBe("Read [the new terms].");
    expect(t("terms", { link: (c: string) => `[${c}]`, b: (c: string) => `*${c}*` })).toBe(
      "Read [the *new* terms].",
    );
    expect(t("plain")).toBe("x");
  });

  it("in a $derived on a namespace with no catalog: no state_unsafe_mutation (R4-17)", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load, onError() {} });
    const w = mountWith(i18n, Derived, { ns: "shop" });
    flushSync();
    expect(w.text()).toBe("title");
    void i18n.load("shop");
    await settle();
    await l.answer("en:shop", { title: "Shop" });
    expect(w.text()).toBe("Shop");
  });
});

describe("useI18n(ns).has", () => {
  const catalogs = {
    account: { de: { greeting: "Willkommen" }, en: { greeting: "Welcome", bye: "Bye" } },
  };

  it.each([
    ["greeting", undefined, true, "Willkommen"],
    ["nope", undefined, false, "nope"],
    ["bye", undefined, true, "Bye"],
    ["bye", false, false, "Bye"],
  ] as const)("has(%s, fallback %s) → %s, t → %s", (key, fallback, has, text) => {
    const { i18n } = make({ locale: "de", fallbackLocale: "en", catalogs });
    const u = during(i18n, () => useI18n("account"));

    const got = [u.has(key, fallback === undefined ? undefined : { fallback }), u.t(key)];

    expect(got).toEqual([has, text]);
  });

  it("one result across switches → has and t agree while a switch is pending and after a later one wins", async () => {
    const l = manualLoader();
    const { i18n } = make({
      locale: "en",
      loader: l.load,
      catalogs: { account: { en: { a: "A-en" } } },
    });
    const u = during(i18n, () => useI18n("account"));
    void i18n.setLocale("de");
    await settle();
    const pending = [u.has("a"), u.t("a"), u.has("b")];
    void i18n.setLocale("fr");
    for (const k of [...new Set(l.requested)].filter((k) => k.startsWith("fr:")))
      await l.answer(k, k === "fr:account" ? { b: "B-fr" } : {});

    await settle();

    expect([pending, [u.has("a"), u.t("a"), u.has("b"), u.t("b")]]).toEqual([
      [true, "A-en", false],
      [false, "a", true, "B-fr"],
    ]);
  });
});
