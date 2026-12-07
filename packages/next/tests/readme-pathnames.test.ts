// @vitest-environment node
/**
 * Fix round S1/S6, N2: every configuration the README's "Localized pathnames" section shows
 * is run through the validator (the README's code blocks are walked, not a hand list), and its
 * matcher variant lets a dotted localized path through where the documented matcher skips it.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// Next's own copy of path-to-regexp, which compiles `config.matcher` (no types shipped).
// @ts-expect-error -- untyped compiled module
import { pathToRegexp as compile } from "next/dist/compiled/path-to-regexp/index.js";

const pathToRegexp = compile as (path: string) => RegExp;
import { defineRouting } from "../src/routing/defineRouting";

const readme = fs.readFileSync(path.resolve(__dirname, "../REFERENCE.md"), "utf8");
const section = readme.slice(
  readme.indexOf("## Localized pathnames"),
  readme.indexOf("\n## ", readme.indexOf("## Localized pathnames") + 3),
);
const blocks = [...section.matchAll(/```ts[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]!);
/** The object literal passed to `defineRouting(...)` in a block. */
const configs = blocks
  .filter((b) => b.includes("defineRouting({"))
  .map((b) => b.slice(b.indexOf("defineRouting(") + "defineRouting(".length, b.lastIndexOf(");")));

describe("REFERENCE.md: Localized pathnames", () => {
  it("has configuration blocks to walk", () => {
    expect(configs.length).toBeGreaterThanOrEqual(2);
  });

  it.each(configs)("this configuration is accepted: %s", (source) => {
    const config = new Function(`return (${source});`)() as Parameters<typeof defineRouting>[0];
    expect(() => defineRouting(config)).not.toThrow();
  });

  it("its matcher variant lets /de/artikel/node.js through; the first entry alone skips it", () => {
    const block = blocks.find((b) => b.includes("matcher"))!;
    const matcher = new Function(
      `return ${block.slice(block.indexOf("["), block.indexOf("]", block.indexOf("matcher")) + 1)};`,
    )() as string[];
    const matches = (entry: string, p: string) => pathToRegexp(entry).test(p);
    expect(matches(matcher[0]!, "/de/artikel/node.js")).toBe(false);
    expect(matcher.some((m) => matches(m, "/de/artikel/node.js"))).toBe(true);
    expect(matches(matcher[0]!, "/de/artikel/hello")).toBe(true);
  });
});
