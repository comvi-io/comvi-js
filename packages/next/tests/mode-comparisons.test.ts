/**
 * Source gate (routing contract 5.12 "one policy function", the core's
 * `locale-routing/tests/mode-comparisons.test.ts` extended to this adapter, lot D1-Next A):
 * "which locale has no prefix" is the core's `prefixUse` / `hasPrefixes` / `impliesDefault`,
 * never a comparison (`===`, `!==`, `switch` `case`) with `"always"`, `"as-needed"` or
 * `"prefix-and-default"` in `packages/next/src`. `"never"` is not restricted (no prefix at all).
 * The gate walks every source file, so a new one is covered without a line here; nothing is
 * allowed.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");
const MODE = /"(always|as-needed|prefix-and-default)"/;
const COMPARISON = new RegExp(
  `(?:[!=]==\\s*${MODE.source})|(?:${MODE.source}\\s*[!=]==)|(?:case\\s+${MODE.source})`,
);

/** Every comparison with a restricted mode string in a source text (comments skipped). */
export function comparisons(text: string): Array<{ line: number; code: string }> {
  const out: Array<{ line: number; code: string }> = [];
  text.split("\n").forEach((code, i) => {
    if (/^\s*(\*|\/\/)/.test(code)) return;
    if (COMPARISON.test(code)) out.push({ line: i + 1, code: code.trim() });
  });
  return out;
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(path.join(dir, e.name))
      : /\.tsx?$/.test(e.name)
        ? [path.join(dir, e.name)]
        : [],
  );
}

describe("mode strings are not compared in @comvi/next", () => {
  it("no source file compares a mode string", () => {
    const files = sources(SRC);
    expect(files.length).toBeGreaterThan(20);
    const stray = files.flatMap((file) =>
      comparisons(readFileSync(file, "utf8")).map(
        ({ line, code }) => `${path.relative(SRC, file)}:${line}: ${code}`,
      ),
    );
    expect(stray).toEqual([]);
  });

  it("the rule sees the planted shape of the bug", () => {
    const planted = [
      "if (localePrefix === 'x') {}",
      '  (localePrefix === "as-needed" && pathLocale === defaultLocale)',
      '  switch (mode) { case "prefix-and-default": }',
      '  "always" !== mode',
      '  localePrefix === "never"',
    ].join("\n");
    expect(comparisons(planted).map((c) => c.line)).toEqual([2, 3, 4]);
  });
});
