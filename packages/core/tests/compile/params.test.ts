/**
 * Plain `{x}` arguments: `String(value)` for every type, never Intl (R3-17); values are
 * never re-parsed as message syntax.
 * Ported by meaning from: params-primitives, missing-param, audit-missing-param-warning-dedup,
 * forged-node-params (a node in a plain {x} is text, owner decision 04.11.2026), security (smuggled placeholders), formatting, formatting-locale-override.
 */
import { describe, expect, it, vi } from "vitest";
import { fmt, sink } from "../helpers";

describe("a plain {x} prints String(value), never through Intl (R3-17)", () => {
  it("an id and a year print as written: 1004 and 2026, not 1,004 and 2,026", () => {
    expect(fmt("Order #{orderId}", { orderId: 1004 })).toBe("Order #1004");
    expect(fmt("Since {year}", { year: 2026 })).toBe("Since 2026");
    expect(fmt("{n}", { n: 1234567 }, "de")).toBe("1234567");
    expect(fmt("{n}", { n: 1234.5678 }, "de")).toBe("1234.5678");
    expect(fmt("{n}", { n: -0 })).toBe("0");
  });

  it("prints the ASCII digits of String() under a non-Latin numbering system", () => {
    for (const l of ["ar-EG", "fa", "th-u-nu-thai"]) expect(fmt("{n}", { n: 109 }, l)).toBe("109");
  });

  it("does not reach Intl for a number, a Date or a string list", () => {
    const spies = (["NumberFormat", "DateTimeFormat", "ListFormat"] as const).map((k) =>
      vi.spyOn(Intl, k),
    );
    fmt("{n} {d} {l}", { n: 1234567, d: new Date(0), l: ["a", "b"] }, "de");
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it("prints a Date as String(date) and an invalid Date as String() does", () => {
    const d = new Date(Date.UTC(2026, 0, 1, 23, 30));
    expect(fmt("on {d}", { d }, "en", sink())).toBe("on " + String(d));
    const env = sink();
    expect(fmt("on {d}", { d: new Date(NaN) }, "en", env)).toBe("on Invalid Date");
    expect(env.errors).toEqual([]);
  });

  it("prints a string list as String(list)", () => {
    expect(fmt("{l}", { l: ["a", "b", "c"] })).toBe("a,b,c");
    expect(fmt("{l}", { l: [] }, "de")).toBe("");
    // R3-17 "every type": a list of numbers or Dates prints as String(list) too.
    expect(fmt("{l}", { l: [1, 2] }, "de")).toBe("1,2");
    expect(fmt("{l}", { l: [1234567, "x"] }, "de")).toBe("1234567,x");
  });

  it.each([
    ["a string", "x", "x"],
    ["true", true, "true"],
    ["false", false, "false"],
    ["zero", 0, "0"],
    ["an empty string", "", ""],
    ["a bigint", 10n, "10"],
    ["NaN", NaN, "NaN"],
  ])("prints %s", (_l, x, want) => {
    expect(fmt("[{x}]", { x })).toBe(`[${want}]`);
  });

  // Owner decision 04.11.2026: a plain {x} is always text. Markup comes only from tags
  // (`<b>{x}</b>`) through their handlers; a framework node or an object in a plain {x}
  // prints String(value), as every other value does. A function is the exception: its
  // String() is its source (server code in a server render), so it is a missing value.
  it("prints an object and a list holding one as String(value), never a rich part", () => {
    const node = { $$typeof: Symbol.for("react.element") };
    expect(fmt("a {x} b", { x: node })).toBe("a [object Object] b");
    expect(fmt("{x}", { x: ["a", node] })).toBe("a,[object Object]");
    expect(fmt("{x}", { x: [[1, 2], 3] })).toBe("1,2,3");
    // An object's own toString is what String() calls (a Solid SSR template `{ t }` has none).
    expect(fmt("[{x}]", { x: { t: "<img src=x>" } })).toBe("[[object Object]]");
    expect(fmt("[{x}]", { x: { toString: () => "<i>" } })).toBe("[<i>]");
  });

  it("renders JSON-forged node shapes as text (no special casing)", () => {
    const forged = JSON.parse('{"$$typeof":"react.element","type":"script"}');
    expect(fmt("{x}", { x: forged })).toBe("[object Object]");
  });

  it("a tag handler still renders markup around a text {x}", () => {
    const b = (c: unknown) => ({ el: "b", c });
    expect(fmt("Hi <b>{x}</b>!", { x: "<i>Ann</i>", b })).toEqual([
      "Hi ",
      { el: "b", c: ["<i>Ann</i>"] },
      "!",
    ]);
    // A param keyed by a tag name is that tag's handler, not a {x} value.
    const x = (c: unknown) => ({ c });
    expect(fmt("<x>a</x> {x}", { x }, "en", sink())).toEqual([{ c: ["a"] }, " {x}"]);
  });
});

describe("values are never re-parsed", () => {
  it.each([
    ["{other}"],
    ["{n, plural, other {#}}"],
    ["<b>x</b>"],
    ["'{'"],
    ["<script>alert(1)</script>"],
  ])("%s inside a value prints as written", (value) => {
    expect(fmt("[{x}]", { x: value, other: "SMUGGLED", b: () => "TAG" })).toBe(`[${value}]`);
  });
});

describe("a missing parameter", () => {
  it.each([
    ["absent", {}],
    ["undefined", { x: undefined }],
    ["null", { x: null }],
  ])("%s → {x}, missing_param reported", (_l, params) => {
    const env = sink();
    expect(fmt("Hi {x}!", params, "en", env)).toBe("Hi {x}!");
    expect(env.errors).toEqual([
      expect.objectContaining({ code: "missing_param", key: "k", locale: "en" }),
    ]);
  });

  it("a function value (a tag handler named in a plain {x}) → {x}, missing_param reported, no source printed", () => {
    const env = sink();
    const secret = () => "SERVER_ONLY_SOURCE";

    const out = fmt("See {link}!", { link: secret }, "en", env);

    expect(out).toBe("See {link}!");
    expect(env.errors).toEqual([
      expect.objectContaining({ code: "missing_param", key: "k", locale: "en", param: "link" }),
    ]);
  });

  it("with no params object at all → {x}", () => {
    expect(fmt("Hi {x}!", undefined, "en", sink())).toBe("Hi {x}!");
  });

  // An ORDINARY params object: catalog text (translator-controlled) may name anything that
  // lives on Object.prototype; none of it may become a value, a selector or a tag handler.
  it.each(["toString", "constructor", "__proto__", "valueOf", "hasOwnProperty"])(
    "{%s} with a plain {} is missing, never the inherited member",
    (name) => {
      const env = sink();
      expect(fmt(`[{${name}}]`, { n: 1 }, "en", env)).toBe(`[{${name}}]`);
      expect(env.errors).toEqual([expect.objectContaining({ code: "missing_param" })]);
    },
  );

  it("an inherited member is not a select value", () => {
    const env = sink();
    expect(fmt("{constructor, select, function {F} other {O}}", {}, "en", env)).toBe("O");
    expect(env.errors).toEqual([expect.objectContaining({ code: "missing_param" })]);
  });

  it("an inherited member is not a plural count", () => {
    const env = sink();
    expect(fmt("{valueOf, plural, other {#}}", {}, "en", env)).toBe("{valueOf}");
    expect(env.errors).toEqual([expect.objectContaining({ code: "missing_param" })]);
  });

  it.each(["valueOf", "hasOwnProperty", "toString", "constructor"])(
    "<%s>x</…> with a plain {} renders its children, never calls the inherited method",
    (name) => {
      expect(() => fmt(`a <${name}>x</${name}> b`, { n: 1 }, "en", sink())).not.toThrow();
      expect(fmt(`a <${name}>x</${name}> b`, { n: 1 }, "en", sink())).toBe("a x b");
    },
  );

  it("an OWN property with a prototype name is a parameter like any other", () => {
    expect(fmt("{toString} <valueOf>x</valueOf>", { toString: "T", valueOf: () => "V" })).toBe(
      "T V",
    );
  });

  it("inside tag children renders {x} inside the children", () => {
    expect(fmt("<b>{x}</b>", { b: (c: readonly unknown[]) => ({ c }) }, "en", sink())).toEqual([
      { c: ["{x}"] },
    ]);
  });

  it("without an env (no instance), each missing parameter of each render is printed: the once-per-instance memory is the instance's (lot K1 D4)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fmt("{x}", {}, "en", undefined, "a");
    fmt("{x}", {}, "en", undefined, "a");
    fmt("{x} {y}", {}, "en", undefined, "c");
    expect(error.mock.calls.map((c) => c[0])).toEqual([
      '[@comvi/core] missing_param "a" (en): no value for {x}',
      '[@comvi/core] missing_param "a" (en): no value for {x}',
      '[@comvi/core] missing_param "c" (en): no value for {x}',
      '[@comvi/core] missing_param "c" (en): no value for {y}',
    ]);
  });
});
