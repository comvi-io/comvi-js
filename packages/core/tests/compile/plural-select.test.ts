/**
 * plural / selectordinal / select beyond the golden table.
 * Ported by meaning from: pluralization, select, icu-select-branch-rendering,
 * icu-exact-plural-selectors, icu-invalid-plural-param, icu-argument-shapes,
 * icu-nested-comma, empty-translation-fallback (branch half).
 */
import { describe, expect, it, vi } from "vitest";
import { compile, render } from "../../src/compile/cache";
import { _resetIntlCache } from "../../src/compile/fmt";
import { fmt, sink } from "../helpers";

describe("plural", () => {
  it("selects the CLDR category of the locale", () => {
    const t = "{n, plural, one {# день} few {# дні} many {# днів} other {# дня}}";
    expect([1, 2, 5, 21, 22, 25, 1.5].map((n) => fmt(t, { n }, "uk"))).toEqual([
      "1 день",
      "2 дні",
      "5 днів",
      "21 день",
      "22 дні",
      "25 днів",
      "1,5 дня",
    ]);
  });

  it("matches an exact selector before the category, and compares numbers (=1.0, =01, =-0)", () => {
    expect(fmt("{n, plural, =1.0 {exact} one {one} other {#}}", { n: 1 })).toBe("exact");
    expect(fmt("{n, plural, =01 {exact} other {#}}", { n: 1 })).toBe("exact");
    expect(fmt("{n, plural, =-0 {zero} other {#}}", { n: 0 })).toBe("zero");
    expect(fmt("{n, plural, =0 {zero} other {#}}", { n: -0 })).toBe("zero");
    expect(fmt("{n, plural, =2.5 {two and a half} other {#}}", { n: 2.5 })).toBe("two and a half");
  });

  // The selector check is one regular-expression call, so there is no step to count: a regex
  // that backtracks quadratically on `=` + 200,000 digits + a letter takes minutes, the
  // linear one milliseconds. The pin is that this test ends within the runner's default
  // timeout (Vitest fails a synchronous test that returns after it).
  it("refuses a 200,000-digit exact selector with a trailing letter in linear time", () => {
    const env = sink();
    const t = "{n, plural, =" + "1".repeat(200_000) + "x {a} other {b}}";
    expect(fmt(t, { n: 1 }, "en", env)).toBe("k");
    expect(env.errors.map((e) => e.code)).toEqual(["syntax"]);
  });

  it("honours exact selectors on selectordinal", () => {
    expect(fmt("{n, selectordinal, =1 {first} one {#st} other {#th}}", { n: 1 })).toBe("first");
    expect(fmt("{n, selectordinal, =1 {first} one {#st} other {#th}}", { n: 21 })).toBe("21st");
  });

  it("applies offset to the category and to #, but not to exact selectors", () => {
    const t = "{n, plural, offset:2 =2 {just us} one {us and # more} other {us and # more}}";
    expect(fmt(t, { n: 2 })).toBe("just us");
    expect(fmt(t, { n: 3 })).toBe("us and 1 more");
    expect(fmt(t, { n: 1002 }, "de")).toBe("us and 1.000 more");
  });

  it.each([
    ["missing", {}],
    ["null", { n: null }],
    ["a word", { n: "many" }],
    ["a non-numeric string", { n: "1 item" }],
    ["NaN", { n: NaN }],
    ["an empty string", { n: "" }],
    ["a blank string", { n: "  " }],
    ["the string NaN", { n: "NaN" }],
    ["a boolean", { n: true }],
    ["an object", { n: {} }],
  ])("renders {n} and reports missing_param when the count is %s", (_label, params) => {
    const env = sink();
    expect(fmt("You have {n, plural, one {# item} other {# items}}.", params, "en", env)).toBe(
      "You have {n}.",
    );
    expect(env.errors).toEqual([
      expect.objectContaining({ code: "missing_param", key: "k", locale: "en" }),
    ]);
  });

  // Owner decision 27.10.2026: a numeric string is converted with Number(), as in 0.7
  // (ICU4C rejects strings; the golden table has `coerced` rows rendered by ICU4C from
  // the converted number).
  it.each([
    ["1", "en", "1 item"],
    ["5", "en", "5 items"],
    [" 2.5 ", "en", "2.5 items"],
    ["1234.5", "de", "1.234,5 items"],
    ["-0", "en", "-0 items"],
    ["1e3", "en", "1,000 items"],
  ])("converts the numeric string %j to a count [%s]", (n, locale, out) => {
    const env = sink();
    expect(fmt("{n, plural, one {# item} other {# items}}", { n }, locale, env)).toBe(out);
    expect(env.errors).toEqual([]);
  });

  it("matches exact selectors and offset on a numeric string", () => {
    const t = "{n, plural, offset:1 =0 {nobody} =1 {you} other {you and # more}}";
    expect(fmt(t, { n: "0" })).toBe("nobody");
    expect(fmt(t, { n: "1" })).toBe("you");
    expect(fmt(t, { n: "3" })).toBe("you and 2 more");
    expect(fmt("{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}", { n: "22" })).toBe(
      "22nd",
    );
  });

  it("names the argument type in the development message", () => {
    const env = sink();
    fmt("{n, selectordinal, other {#th}}", { n: "x" }, "en", env);
    expect(env.errors[0].message).toContain(
      '{n, selectordinal} needs a number or a numeric string, got "x"',
    );
    fmt("{n, plural, other {#}}", { n: true }, "en", env);
    expect(env.errors[1].message).toContain("got boolean");
  });

  it("renders an empty branch as empty text", () => {
    expect(fmt("[{n, plural, =0 {} other {#}}]", { n: 0 })).toBe("[]");
  });

  it("renders deeply nested arguments", () => {
    const t =
      "{a, plural, one {{b, select, x {{c, selectordinal, one {#st} other {#th}}} other {b}}} other {many}}";
    expect(fmt(t, { a: 1, b: "x", c: 2 })).toBe("2th");
    expect(fmt(t, { a: 1, b: "x", c: 21 })).toBe("21st");
    expect(fmt(t, { a: 5, b: "x", c: 1 })).toBe("many");
  });
});

describe("select", () => {
  const t = "{g, select, female {She} male {He} other {They}}";

  it("matches the value as a string and falls back to other", () => {
    expect(fmt(t, { g: "female" })).toBe("She");
    expect(fmt(t, { g: "unknown" })).toBe("They");
    expect(fmt("{v, select, 1 {one} true {yes} other {o}}", { v: 1 })).toBe("one");
    expect(fmt("{v, select, 1 {one} true {yes} other {o}}", { v: true })).toBe("yes");
  });

  it("never resolves a branch through Object.prototype", () => {
    for (const g of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(fmt(t, { g })).toBe("They");
    }
  });

  it("renders other and reports missing_param for a missing value", () => {
    const env = sink();
    expect(fmt(t, {}, "en", env)).toBe("They");
    expect(env.errors.map((e) => e.code)).toEqual(["missing_param"]);
  });

  it("renders params, tags and nested arguments inside the chosen branch", () => {
    const t2 =
      "{g, select, female {<b>{name}</b> has {n, plural, one {# cat} other {# cats}}} other {x}}";
    expect(
      fmt(t2, { g: "female", name: "Ann", n: 2, b: (c: readonly unknown[]) => `*${c.join("")}*` }),
    ).toBe("*Ann* has 2 cats");
  });

  it("accepts non-ASCII selectors", () => {
    expect(fmt("{g, select, жінка {Вона} other {Воно}}", { g: "жінка" }, "uk")).toBe("Вона");
  });
});

describe("argument shapes", () => {
  it("trims spaces around the name and the type", () => {
    expect(fmt("{  n  ,  plural  ,  other  {#}  }", { n: 3 })).toBe("3");
    expect(fmt("{ name }", { name: "x" })).toBe("x");
  });

  it("accepts a choice whose brace follows the selector directly", () => {
    expect(fmt("{n,plural,one{#}other{#s}}", { n: 2 })).toBe("2s");
  });

  it("resolves a parameter whose name ends in a type name", () => {
    expect(fmt("{myplural}", { myplural: "ok" })).toBe("ok");
  });

  it("keeps a quoted comma or brace inside a branch as text", () => {
    expect(fmt("{n, plural, other {a',' b '{x}' c}}", { n: 1 })).toBe("a',' b {x} c");
  });
});

describe("select diagnostics and branch choice", () => {
  it("names the select in the development missing_param message", () => {
    const env = sink();
    fmt("{g, select, a {A} other {O}}", {}, "en", env, "s");
    expect(env.errors).toEqual([
      expect.objectContaining({
        code: "missing_param",
        param: "g",
        message: "no value for {g, select}; rendering its `other` branch",
      }),
    ]);
  });

  it("never picks a branch called null or undefined for a missing value", () => {
    const t = "{g, select, null {N} undefined {U} other {O}}";
    expect(fmt(t, { g: null }, "en", sink())).toBe("O");
    expect(fmt(t, {}, "en", sink())).toBe("O");
    expect(fmt(t, { g: "null" })).toBe("N");
  });
});

describe("plural rules per message", () => {
  it("keeps the rules of the last locale: no new PluralRules for a repeat render", () => {
    const c = compile("{n, plural, one {#} other {#s}}", "k");
    expect(render(c, { n: 1 }, "en")).toBe("1");
    _resetIntlCache();
    const rules = vi.spyOn(Intl, "PluralRules");
    expect(render(c, { n: 2 }, "en")).toBe("2s");
    expect(rules).not.toHaveBeenCalled();
    expect(render(c, { n: 2 }, "uk")).toBe("2s");
    expect(rules).toHaveBeenCalledTimes(1);
  });
});
