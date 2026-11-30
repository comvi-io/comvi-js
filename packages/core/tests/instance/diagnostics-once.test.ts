/**
 * Read diagnostics once per instance (owner 29.11, lot K1 D1–D8): `missing_key`,
 * `missing_param` and `syntax` reach `onError` once per (code, locale, ns, key, param) per
 * instance until a catalog of that namespace changes; `load_failed` and `invalid_locale` stay
 * events. Counted in calls, never in time.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { I18nError } from "../../src/errors";
import { recordFor, type Render } from "../../src/compile/cache";
import { createI18n } from "../../src/instance";
import { core, state, translate, view } from "../../src/internal";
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

describe("a catalog change re-arms only what depends on it (D2, review fix)", () => {
  it("add() of messages the slot already renders re-arms nothing; a real change of the answering slot does", () => {
    const { i18n, errors } = make({ locale: "en", messages: { en: { p: "{x}", q: "y" } } });
    i18n.t("p");
    i18n.add("en", { p: "{x}" }); // the same message: the slot does not change
    i18n.add("en", { q: "y" });
    i18n.t("p");
    expect(errors).toHaveLength(1);
    i18n.add("en", { q: "changed" }); // the answering slot changed
    i18n.t("p");
    expect(codes(errors)).toEqual([
      ["missing_param", "en", "default", "p", "x"],
      ["missing_param", "en", "default", "p", "x"],
    ]);
  });

  it("a slot of a locale outside the read's chain re-arms nothing (a switch landing fr-CA, then fr)", () => {
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { p: "{x}" } },
    });
    i18n.t("p");
    i18n.t("gone");
    i18n.add("fr-CA", { a: "x" });
    i18n.add("fr", { a: "x" });
    i18n.t("p");
    i18n.t("gone");
    expect(errors).toHaveLength(2);
  });

  it("missing_key and the fallback warning depend on the read's chain: a fallback locale's slot re-arms, an unrelated one does not", () => {
    const warn: MockInstance = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { i18n, errors } = make({
      locale: "de",
      fallbackLocale: "en",
      messages: { de: {}, en: { b: "en" } },
    });
    const read = () => (i18n.t("gone"), i18n.t("b"));
    read();
    i18n.add("fr", { z: "z" });
    read();
    expect([errors.length, warn.mock.calls.length]).toEqual([1, 1]);
    i18n.add("en", { z: "z" }); // in de's chain
    read();
    expect([errors.length, warn.mock.calls.length]).toEqual([2, 2]);
  });

  it("a renderer error depends on the slot that answered, not on the read's other pairs", () => {
    const { i18n, errors } = make({
      locale: "de",
      fallbackLocale: "en",
      messages: { de: { other: "o" }, en: { p: "{x}" } },
    });
    i18n.t("p");
    i18n.add("de", { other: "changed" });
    i18n.t("p");
    expect(errors).toHaveLength(1);
    i18n.add("en", { other: "changed" });
    i18n.t("p");
    expect(errors).toHaveLength(2);
  });

  it("another namespace re-arms nothing", () => {
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { p: "{x}" } },
      catalogs: { shop: { en: {} } },
    });
    i18n.t("p");
    i18n.add("en", { a: "x" }, "shop");
    i18n.t("p");
    expect(errors).toHaveLength(1);
  });

  it("a load landing in the read's chain re-arms; a failed load does not", async () => {
    const { load, answer, fail } = manualLoader();
    const { i18n, errors } = make({
      locale: "en",
      fallbackLocale: "de",
      messages: { en: { p: "{x}" } },
      loader: load,
    });
    await fail("de:default");
    i18n.t("p");
    i18n.t("gone");
    expect(errors.map((e) => e.code)).toEqual(["load_failed", "missing_param", "missing_key"]);
    const r = i18n.load("default"); // the explicit retry
    await fail("de:default");
    await r;
    i18n.t("p");
    i18n.t("gone");
    expect(errors.map((e) => e.code)).toEqual([
      "load_failed",
      "missing_param",
      "missing_key",
      "load_failed",
    ]);
    const r2 = i18n.load("default");
    await answer("de:default", { z: "z" });
    await r2;
    i18n.t("p"); // en answered: its slot did not change
    i18n.t("gone"); // de is in en's chain: armed again
    expect(errors.map((e) => e.code).slice(4)).toEqual(["missing_key"]);
  });

  it("Core.f with the same catalog re-arms nothing; a changed catalog does; null removing a slot does, null on a failed pair does not", () => {
    const { i18n, errors } = make({
      locale: "en",
      fallbackLocale: "de",
      messages: { en: { p: "{x}" }, de: { z: "z" } },
    });
    const read = () => (i18n.t("p"), i18n.t("gone"));
    read();
    core(i18n).f("en", "default", { p: "{x}" });
    core(i18n).f("en", "default", { p: "{x}" });
    read();
    expect(errors).toHaveLength(2);
    core(i18n).f("en", "default", { p: "{x}", q: "new" });
    read();
    expect(errors).toHaveLength(4);
    core(i18n).f("de", "default", null); // a slot of en's chain leaves
    read();
    expect(errors.map((e) => e.code).slice(4)).toEqual(["missing_key"]);
    core(i18n).f("de", "default", null); // already failed: nothing changes
    read();
    expect(errors).toHaveLength(5);
  });
});

describe("render envs (review item 9)", () => {
  it("namespaces alternating under one joiner keep one env each: nothing is rebuilt", () => {
    const one = { m: "<b>x</b>" };
    const two = { m: "<b>y</b>" };
    const { i18n } = make({ locale: "en", catalogs: { default: { en: one }, shop: { en: two } } });
    const join = (c: unknown[]) => c;
    const b = { b: (c: unknown) => c };
    const read = (ns: string) => core(i18n).tr(core(i18n).s(), "m", b, ns, join);
    read("default");
    read("shop");
    const envs: unknown[] = [];
    for (const c of [one, two]) {
      const rec = recordFor(c);
      const f = rec.m as Render;
      rec.m = (p, l, x) => (envs.push(x), f(p, l, x));
    }
    for (let k = 0; k < 3; k++) {
      read("default");
      read("shop");
    }
    expect(new Set(envs).size).toBe(2);
  });
});

describe("ingestion reports are not read diagnostics (review item 3)", () => {
  it("a flat/nested collision does not swallow the parser's syntax report of the kept message", () => {
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { "a.b": "{oops", a: { b: "second" } } as never },
    });
    expect(i18n.t("a.b")).toBe("a.b");
    i18n.t("a.b");
    expect(codes(errors)).toEqual([
      ["syntax", "en", "default", "a.b"],
      ["syntax", "en", "default", "a.b"],
    ]);
    expect(errors[1].message).toContain("unclosed");
  });
});

describe("identities (review items 8, 10)", () => {
  it("a key with a comma or NUL never shares an id with another (locale, key)", () => {
    const { i18n, errors } = make({ locale: "en", messages: { en: {} } });
    i18n.t("x,k");
    i18n.t("x\u0000k");
    i18n.t("x");
    expect(errors.map((e) => e.key)).toEqual(["x,k", "x\u0000k", "x"]);
  });

  it("an invalid view locale with a comma does not collide with a key with a comma (the internal view path)", () => {
    const { i18n, errors } = make({ locale: "en", fallbackLocale: "en", messages: { en: {} } });
    translate(i18n, view(i18n, state(i18n), {}, "en,x"), "k");
    i18n.t("x,k");
    expect(codes(errors).filter((c) => c[0] == "missing_key")).toEqual([
      ["missing_key", "en,x", "default", "k"],
      ["missing_key", "en", "default", "x,k"],
    ]);
  });

  it("namespaces named __proto__ and constructor keep their own memory and touch no prototype", () => {
    const { i18n, errors } = make({
      locale: "en",
      catalogs: { ["__proto__"]: { en: { p: "{x}" } }, constructor: { en: { p: "{x}" } } } as never,
    });
    for (let k = 0; k < 2; k++) {
      i18n.t("p", { ns: "__proto__" });
      i18n.t("p", { ns: "constructor" });
    }
    expect(errors.map((e) => e.ns)).toEqual(["__proto__", "constructor"]);
    expect(Object.prototype).not.toHaveProperty('["missing_param"');
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it("one catalog object shared by two instances: each reports to its own handler, in its own namespace", () => {
    const shared = { p: "{x}" };
    const a = make({ locale: "en", catalogs: { one: { en: shared } } });
    const b = make({ locale: "en", catalogs: { two: { en: shared } } });
    for (let k = 0; k < 2; k++) {
      a.i18n.t("p", { ns: "one" });
      b.i18n.t("p", { ns: "two" });
    }
    expect([codes(a.errors), codes(b.errors)]).toEqual([
      [["missing_param", "en", "one", "p", "x"]],
      [["missing_param", "en", "two", "p", "x"]],
    ]);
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
