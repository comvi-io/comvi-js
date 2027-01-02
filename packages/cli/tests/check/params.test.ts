import { describe, expect, it } from "vitest";
import { check } from "./run";

describe("check rule: params", () => {
  it("reports differing parameter names as an error, each side sorted", () => {
    const report = check({ a: "{b} and {a}" }, { a: "{a} only" });

    expect(report.locales.de.params).toEqual([{ key: "a", source: ["a", "b"], target: ["a"] }]);
    expect(report.summary.params).toBe(1);
    expect(report.errors).toBe(1);
    expect(report.ok).toBe(false);
  });

  it("reports a renamed parameter of the same count", () => {
    const report = check({ a: "Hi {name}" }, { a: "Hallo {nom}" });

    expect(report.locales.de.params).toEqual([{ key: "a", source: ["name"], target: ["nom"] }]);
  });

  it("passes a plain parameter only the target has: the types ask for it", () => {
    const report = check({ a: "Hi", b: "{x}" }, { a: "Hallo {name}", b: "{x} {name}" });

    expect([report.errors, report.warnings]).toEqual([0, 0]);
    expect(check({ a: "Hi" }, { a: "{name}" }, { strict: true }).ok).toBe(true);
  });

  it("lists every param the types take from a target, by name and not as a finding", () => {
    const report = run(
      "Hi {name} {count}",
      "{g, select, other {x}} {nmae} {count, plural, other {#}}",
      "{g, select, other {x}} {name} {count}",
    );
    expect(report.translationParams).toEqual([
      { param: "count", locales: ["de"], keys: ["k"] },
      { param: "g", locales: ["de", "fr"], keys: ["k"] },
      { param: "nmae", locales: ["de"], keys: ["k"] },
    ]);
    expect(report.errors).toBe(1);
    expect(run("{x}", "{x}", "{x}").translationParams).toEqual([]);
  });

  it("reports a select with a name the types cannot take once, as a params finding", () => {
    const report = check(
      { a: "<link>x</link>" },
      { a: "<link>x</link> {link, select, other {y}}" },
    );
    expect([report.summary.params, report.summary.select]).toEqual([1, 0]);
  });

  it("does not list a param the types cannot take: it is a finding", () => {
    expect(run("Files", "{link}", "<link>x</link>").translationParams).toEqual([]);
    expect(run("Files", "{locale}", "x").translationParams).toEqual([]);
  });

  it.each([
    ["select", "{formality, select, formal {Ihre} other {Deine}} {name}"],
    ["plural", "{n, plural, one {#} other {#}} {name}"],
    ["selectordinal", "{n, selectordinal, one {#} other {#}} {name}"],
  ])("passes a %s only the target has: the types ask for it", (_, target) => {
    const report = check({ a: "Yours, {name}" }, { a: target });

    expect(report.errors).toBe(0);
    expect(report.warnings).toBe(0);
  });

  const run = (en: string, de: string, fr: string) =>
    check(
      {},
      {},
      {
        translations: {
          en: { default: { k: en } },
          de: { default: { k: de } },
          fr: { default: { k: fr } },
        },
        targets: ["de", "fr"],
      },
    );

  it("reports only the missing param where the target adds a select and drops one", () => {
    const report = check({ a: "For {owner}" }, { a: "{g, select, other {x}}" });
    expect(report.locales.de.params).toEqual([{ key: "a", source: ["owner"], target: ["g"] }]);
    expect(report.locales.de.select).toEqual([]);
  });

  it("reports a select whose name another target uses as a tag, whichever comes first", () => {
    const select = "{link, select, other {x}}";
    const tag = "<link>x</link>";
    expect(run("Files", select, tag).locales.de.params).toHaveLength(1);
    expect(run("Files", tag, select).locales.fr.params).toHaveLength(1);
  });

  it("passes a plain param in one target and a choice in another: one value fits both", () => {
    const select = "{n, select, a {x} other {y}}";
    expect(run("Files", "{n}", select).errors).toBe(0);
    expect(run("Files", select, "{n}").errors).toBe(0);
  });

  it("reports a plain param whose name another target uses as a tag", () => {
    expect(run("Files", "{link}", "<link>x</link>").locales.de.params).toHaveLength(1);
    const overPlain = run("{link}", "{link, plural, one {#} other {#}}", "{link} <link>x</link>");
    expect(overPlain.locales.de.params).toHaveLength(1);
  });

  it("passes a plural in one target and a selectordinal in another: both take a number", () => {
    const plural = "{n, plural, one {#} other {#}}";
    const report = run("Files", plural, "{n, selectordinal, one {#} other {#}}");
    expect(report.summary.params).toBe(0);
  });

  it("reports a choice the targets write as different kinds, in each of them", () => {
    const plural = "{n, plural, one {#} other {#}}";
    const select = "{n, select, a {x} other {y}}";
    const added = run("Files", plural, select);
    const finding = { key: "k", source: [] as string[], target: ["n"], conflicts: ["n"] };
    expect(added.locales.de.params).toEqual([finding]);
    expect(added.locales.fr.params).toEqual([finding]);
    expect([added.errors, added.translationParams]).toEqual([2, []]);
    // Over a plain {n} too, whichever locale comes first.
    for (const report of [run("{n}", plural, select), run("{n}", select, plural)]) {
      expect(report.locales.de.params).toEqual([{ ...finding, source: ["n"] }]);
      expect(report.locales.fr.params).toEqual([{ ...finding, source: ["n"] }]);
      expect(report.errors).toBe(2);
    }
    expect(run("Files", select, select).errors).toBe(0);
  });

  it("passes the plain param of a target where two others disagree: either value fits it", () => {
    const messages = {
      en: "Files",
      de: "{n, select, other {y}}",
      fr: "{n, plural, one {#} other {#}}",
      pl: "{n}",
    };
    const translations = Object.fromEntries(
      Object.entries(messages).map(([locale, k]) => [locale, { default: { k } }]),
    );
    const report = check({}, {}, { translations, targets: ["de", "fr", "pl"] });
    expect([report.locales.pl.params, report.errors]).toEqual([[], 2]);
    expect(report.translationParams).toEqual([]);
  });

  it.each([
    "{n, plural, one {#} other {#}} {n, select, a {x} other {y}}",
    "{n, select, a {x} other {y}} {n, plural, one {#} other {#}}",
  ])("reports one target using a name as both kinds: %s", (target) => {
    expect(check({ a: "Hi" }, { a: target }).summary.select).toBe(1);
    expect(check({ a: "{n}" }, { a: target }).summary.select).toBe(1);
    expect(check({ a: "Hi" }, { a: target }).translationParams).toEqual([]);
  });

  it("reports a misspelt param beside an accepted select, and a renamed select", () => {
    const beside = check({ a: "Hi {name}" }, { a: "{g, select, other {x}} {nmae}" });
    expect(beside.locales.de.params).toEqual([
      { key: "a", source: ["name"], target: ["g", "nmae"] },
    ]);
    expect(beside.locales.de.select).toEqual([]);

    const renamed = check({ a: "{g, select, other {x}}" }, { a: "{h, select, other {x}}" });
    expect(renamed.locales.de.params).toEqual([{ key: "a", source: ["g"], target: ["h"] }]);
  });

  it("passes the same names in another order and repeated", () => {
    const report = check(
      { a: "{x} {y}", b: "{n, plural, one {#} other {#}} {who}" },
      { a: "{y} {x} {y}", b: "{who}: {n, plural, other {#}}" },
    );

    expect(report.locales.de.params).toEqual([]);
    expect(report.errors).toBe(0);
  });

  it("reads each source message once however many targets compare against it", () => {
    const report = check(
      {},
      {},
      {
        translations: {
          en: { default: { a: "{x}" } },
          de: { default: { a: "{x}" } },
          fr: { default: { a: "{y}" } },
        },
        targets: ["de", "fr"],
      },
    );

    expect(report.locales.de.params).toEqual([]);
    expect(report.locales.fr.params).toEqual([{ key: "a", source: ["x"], target: ["y"] }]);
  });
});
