import { describe, expect, it } from "vitest";
import { CatalogCheck } from "../../src/core/CatalogCheck";
import { check } from "./run";

describe("check rule: tags", () => {
  it("reports a target that drops a tag the source uses as an error", () => {
    const report = check({ a: "Read the <link>terms</link>" }, { a: "Lies die Bedingungen" });

    expect(report.locales.de.tags).toEqual([{ key: "a", source: ["link"], target: [] }]);
    expect(report.summary.tags).toBe(1);
    expect(report.errors).toBe(1);
    expect(report.ok).toBe(false);
  });

  it("reports a target that uses a different tag", () => {
    const report = check({ a: "Read the <link>terms</link>" }, { a: "Lies <b>sie</b>" });

    expect(report.locales.de.tags).toEqual([{ key: "a", source: ["link"], target: ["b"] }]);
  });

  it("passes the same tags", () => {
    const report = check(
      { a: "<b>Read</b> <link>terms</link>" },
      { a: "<link>Lies</link> <b>sie</b>" },
    );

    expect(report.locales.de.tags).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("reports target tags as an added-tag warning when the source has none", () => {
    const target = { a: "Lies <link>die <b>Bedingungen</b></link><br/>, <b>bitte</b>" };
    const report = check({ a: "Read the terms" }, target);

    expect(report.locales.de.addedTag).toEqual([{ key: "a", tags: ["b", "br", "link"] }]);
    expect(report.locales.de.tags).toEqual([]);
    expect([report.summary.addedTag, report.warnings, report.errors]).toEqual([1, 1, 0]);
    expect(report.ok).toBe(true);
    expect(check({ a: "Read the terms" }, target, { strict: true }).ok).toBe(false);
  });

  it("a tag next to the source's own tags is a tags error, not an added tag too", () => {
    const report = check({ a: "<b>x</b>" }, { a: "<b>x</b> <i>y</i>" });

    expect(report.locales.de.tags).toEqual([{ key: "a", source: ["b"], target: ["b", "i"] }]);
    expect(report.locales.de.addedTag).toEqual([]);
  });

  it("reports no added tag where core stopped reading the source or the target", () => {
    const report = check({ a: "{n, plural", b: "x" }, { a: "<b>x</b>", b: "<b>x</b> {n, plural" });

    expect(report.locales.de.addedTag).toEqual([]);
  });

  // B12: core renders a never-closed opening tag as its own text, so the message is valid
  // (not `syntax`); `check` warns, as the likely typo it is.
  it("reports a never-closed tag in the target as an unclosed-tag warning, not a syntax error", () => {
    const report = check({ a: "x" }, { a: "<b>x <br>" });

    expect(report.locales.de.unclosedTag).toEqual([{ key: "a", tags: ["b", "br"] }]);
    expect(report.locales.de.syntax).toEqual([]);
    expect([report.summary.unclosedTag, report.warnings, report.errors]).toEqual([1, 1, 0]);
    expect(report.ok).toBe(true);
  });

  it("a never-closed tag is no tag of the message: a target that drops the closing tag differs in tags", () => {
    const report = check({ a: "<b>x</b>" }, { a: "<b>x" });

    expect(report.locales.de.tags).toEqual([{ key: "a", source: ["b"], target: [] }]);
    expect(report.locales.de.unclosedTag).toEqual([{ key: "a", tags: ["b"] }]);
  });

  it("reports a never-closed tag in the source once, as a source warning", () => {
    const report = check({ a: "a<br>b" }, { a: "a<br>b" }, { strict: true });

    expect(report.source.unclosedTag).toEqual([{ key: "a", tags: ["br"] }]);
    expect(report.locales.de.unclosedTag).toEqual([{ key: "a", tags: ["br"] }]);
    expect([report.warnings, report.errors, report.ok]).toEqual([2, 0, false]);
  });

  it("reports a closing tag that closes nothing, and a select without other", () => {
    const report = check({ a: "x", b: "y" }, { a: "x</b>", b: "{g, select, m {He}}" });

    expect(report.locales.de.syntax).toEqual([
      { key: "a", message: "`</b>` closes no open tag" },
      { key: "b", message: "`{g, select, …}` needs an `other` branch" },
    ]);
    expect(report.errors).toBe(2);
  });

  it("reports a broken source message once, as a syntax error", () => {
    const report = CatalogCheck.run({
      translations: {
        en: { default: { a: "<b>x</i>" } },
        de: { default: { a: "<b>x</b>" } },
        fr: { default: { a: "<b>x</b>" } },
      },
      source: "en",
      targets: ["de", "fr"],
      namespaces: ["default"],
    });

    expect(report.source.syntax).toEqual([{ key: "a", message: "`</i>` closes no open tag" }]);
    expect(report.locales.de.syntax).toEqual([]);
    expect(report.summary.syntax).toBe(1);
    expect(report.errors).toBe(1);
  });

  it("a plural without other is a plural finding, not a second syntax finding", () => {
    const report = check({ a: "{n, plural, one {#} other {#}}" }, { a: "{n, plural, one {#}}" });

    expect(report.locales.de.syntax).toEqual([]);
    expect(report.locales.de.plural).toEqual([
      { key: "a", argument: "n", problem: "missing-other", categories: ["other"] },
    ]);
    expect(report.errors).toBe(1);
  });

  // B12: a tag counts once it closes, so a target that breaks before its closing tag has
  // no tags at all; comparing them would report a difference nobody wrote.
  it.each([
    ["<b>{n}</b> files", "<b>{n, number}</b> Dateien"],
    ["<link>terms</link>", "<link>terms {x</link>"],
    ["<b>{n, plural, one {#} other {#}}</b>", "<b>{n, plural, one {#}}</b>"],
  ])("a target broken before its closing tag (%s → %s) is no tags finding", (source, target) => {
    const report = check({ a: source }, { a: target });

    expect(report.locales.de.tags).toEqual([]);
  });

  it("compares no params of a key core cannot read to the end", () => {
    const report = check({ a: "<b>{x}</b> {y}" }, { a: "<b>{x}</i> {y}" });

    expect(report.locales.de.params).toEqual([]);
    expect(report.locales.de.syntax).toHaveLength(1);
  });
});
