import { describe, expect, it } from "vitest";
import { check } from "./run";

describe("check rule: tagParam (B6)", () => {
  it("reports a name that is both a param and a tag of one message, in source and targets", () => {
    // Parameter and tag sets agree across locales, and typegen refuses the message all the same.
    const report = check(
      { a: "{n} <n>more</n>", b: "{count, plural, other {#}} <b>x</b>" },
      { a: "{n} <n>mehr</n>", b: "{count, plural, other {#}} <b>y</b>", c: "<x>{x}</x>" },
    );

    expect(report.source.tagParam).toEqual([{ key: "a", names: ["n"] }]);
    expect(report.locales.de.tagParam).toEqual([
      { key: "a", names: ["n"] },
      { key: "c", names: ["x"] },
    ]);
    expect(report.summary.tagParam).toBe(3);
    expect(report.ok).toBe(false);
  });

  it("passes a tag and a param of different names", () => {
    const report = check({ a: "{n} <b>x</b>" }, { a: "{n} <b>y</b>" });

    expect(report.source.tagParam).toEqual([]);
    expect(report.locales.de.tagParam).toEqual([]);
    expect(report.ok).toBe(true);
  });
});
