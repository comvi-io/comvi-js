/**
 * Every `pathnames` the README shows goes through the validator (fix round F): the test walks
 * the README's code blocks, not names written here.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { unprefixedLocales, validatePathnames } from "../src/runtime/_vendor/locale-routing";

// The README and the reference it hands to the docs site (REFERENCE.md): every block of both.
const README = ["../README.md", "../REFERENCE.md"]
  .map((file) => readFileSync(resolve(__dirname, file), "utf8"))
  .join("\n");
const blocks = [
  ...README.matchAll(/```(?:ts|js|vue|typescript|javascript)\b[^\n]*\n([\s\S]*?)```/g),
]
  .map((m) => m[1]!)
  .filter((code) => code.includes("pathnames:"));

describe("README pathnames snippets", () => {
  it("has at least one", () => expect(blocks.length).toBeGreaterThan(0));
  it.each(blocks)("validates %#", (code) => {
    const locales = /locales:\s*(\[[^\]]*\])/.exec(code)![1]!;
    const start = code.indexOf("{", code.indexOf("pathnames:"));
    let depth = 0;
    let end = start;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      if (code[end] === "}" && --depth === 0) break;
    }
    const map = new Function(`return (${code.slice(start, end + 1)})`)();
    const codes = new Function(`return (${locales})`)() as string[];
    // The snippet's own mode (the module's default is "as-needed"): the core's U for it.
    const mode = (/localePrefix:\s*["']([^"']+)["']/.exec(code)?.[1] ?? "as-needed") as never;
    expect(() =>
      validatePathnames(map, codes, "@comvi/nuxt", {
        emptyRest: true,
        unprefixed: unprefixedLocales(mode, codes) ?? [],
      }),
    ).not.toThrow();
  });
});
