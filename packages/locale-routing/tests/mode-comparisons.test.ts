/**
 * Source gate (design note F.2 #14, narrowed; routing contract 5.12 "one policy function"):
 * "which locale has no prefix" is decided by `prefixUse` and the functions built on it, never
 * by a scattered comparison with a mode string. A comparison (`===`, `!==`, `switch` `case`)
 * with `"always"`, `"as-needed"` or `"prefix-and-default"` may stand only in the places listed
 * here, as data, each with its reason. `"never"` is not restricted (it is "no prefix at all",
 * not a row of the default's policy).
 *
 * The gate walks every source file of the core, so a new file is covered without a line here.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");

/** file → enclosing function → why a comparison with a mode string may stand there. */
export const ALLOWED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "url.ts": {
    prefixUse: "THE policy: the table of design note A.2, one row per mode",
  },
};

const MODE = /"(always|as-needed|prefix-and-default)"/;
const COMPARISON = new RegExp(
  `(?:[!=]==\\s*${MODE.source})|(?:${MODE.source}\\s*[!=]==)|(?:case\\s+${MODE.source})`,
);

/** The function a line sits in: the nearest declaration above it at a shallower indent. */
function enclosing(lines: readonly string[], at: number): string {
  const indent = (s: string) => s.length - s.trimStart().length;
  let limit = indent(lines[at]!);
  for (let i = at; i >= 0; i--) {
    const line = lines[i]!;
    if (!line.trim() || indent(line) >= limit) continue;
    const m = /(?:function\s+(\w+)|(?:const|let)\s+(\w+)\s*=)/.exec(line);
    if (m && indent(line) === 0) return m[1] ?? m[2]!;
    limit = indent(line);
  }
  return "(module)";
}

/** Every comparison with a restricted mode string in a source text: `function` per line. */
export function comparisons(text: string): Array<{ line: number; fn: string; code: string }> {
  const lines = text.split("\n");
  const out: Array<{ line: number; fn: string; code: string }> = [];
  lines.forEach((code, i) => {
    if (/^\s*(\*|\/\/)/.test(code)) return; // a comment
    if (COMPARISON.test(code))
      out.push({ line: i + 1, fn: enclosing(lines, i), code: code.trim() });
  });
  return out;
}

describe("mode strings are compared only in the policy", () => {
  const files = readdirSync(SRC).filter((f) => f.endsWith(".ts"));

  it("every comparison stands in an allowed place", () => {
    const stray = files.flatMap((file) =>
      comparisons(readFileSync(path.join(SRC, file), "utf8"))
        .filter(({ fn }) => !ALLOWED[file]?.[fn])
        .map(({ line, fn, code }) => `${file}:${line} in ${fn}: ${code}`),
    );
    expect(stray).toEqual([]);
  });

  it("every allowed place still holds a comparison (the list does not go stale)", () => {
    for (const [file, fns] of Object.entries(ALLOWED)) {
      const found = new Set(
        comparisons(readFileSync(path.join(SRC, file), "utf8")).map(({ fn }) => fn),
      );
      for (const fn of Object.keys(fns)) expect(found, `${file} ${fn}`).toContain(fn);
    }
  });

  it("the rule sees the planted shape of the bug (F.2 #14)", () => {
    const planted = [
      "export function link(locale: string, mode: string) {",
      '  return mode === "as-needed" && locale === defaultLocale ? path : prefix + path;',
      "}",
    ].join("\n");
    expect(comparisons(planted)).toEqual([
      { line: 2, fn: "link", code: expect.stringContaining('mode === "as-needed"') },
    ]);
  });
});
