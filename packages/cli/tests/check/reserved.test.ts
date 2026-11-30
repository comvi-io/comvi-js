import { describe, expect, it } from "vitest";
import { RESERVED_PARAMS } from "@comvi/typegen";
import { check } from "./run";

describe("check rule: reserved (COM-214)", () => {
  it("reports every reserved name used as a param or a tag in the source, as an error", () => {
    // Walks the generator's one list: check and typegen refuse the same names.
    const source: Record<string, string> = { ok: "Hi {name} <b>x</b>" };
    for (const [i, name] of RESERVED_PARAMS.entries()) {
      source[`p${i}`] = `{${name}}`;
      source[`t${i}`] = `<${name}>x</${name}>`;
    }
    const report = check(source, {});

    const expected = RESERVED_PARAMS.flatMap((name, i) => [
      { key: `p${i}`, names: [name] },
      { key: `t${i}`, names: [name] },
    ]).sort((a, b) => (a.key < b.key ? -1 : 1));
    expect(report.source.reserved).toEqual(expected);
    expect(report.summary.reserved).toBe(RESERVED_PARAMS.length * 2);
    expect(report.ok).toBe(false);
  });

  it("names the key with its namespace, and each reserved name of one message once", () => {
    const report = check(
      {},
      {},
      {
        translations: { en: { shop: { k: "{ns} {locale} <key>x</key>" } }, de: { shop: {} } },
        namespaces: ["shop"],
      },
    );

    expect(report.source.reserved).toEqual([{ key: "shop:k", names: ["key", "locale", "ns"] }]);
    expect(report.errors).toBe(2); // the reserved names, and the missing de translation
  });

  it("passes a message whose names are only like a reserved one", () => {
    const report = check(
      { a: "{nsName} {Locale} <keys>x</keys>" },
      { a: "{nsName} {Locale} <keys>y</keys>" },
    );

    expect(report.source.reserved).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("reports reserved names in target messages too: a target-only tag, a target-only key (B7)", () => {
    const report = check(
      { a: "Hello", b: "Bye" },
      { a: "Hallo <key>x</key>", b: "Tschüss", extra: "{ref}" },
    );

    expect(report.source.reserved).toEqual([]);
    expect(report.locales.de.reserved).toEqual([
      { key: "a", names: ["key"] },
      { key: "extra", names: ["ref"] },
    ]);
    expect(report.summary.reserved).toBe(2);
    expect(report.ok).toBe(false);
  });

  it("reports a target that uses the source's reserved name too, per locale", () => {
    const report = check({ a: "{ns}" }, { a: "{ns}" });

    expect(report.source.reserved).toEqual([{ key: "a", names: ["ns"] }]);
    expect(report.locales.de.reserved).toEqual([{ key: "a", names: ["ns"] }]);
    expect(report.summary.reserved).toBe(2);
  });
});
