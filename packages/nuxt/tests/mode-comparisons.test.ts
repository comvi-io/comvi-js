/**
 * Source gate, the core's rule (`packages/locale-routing/tests/mode-comparisons.test.ts`,
 * routing contract 5.12 "one policy function") extended to this adapter (lot D1-Nuxt, item A):
 * "which locale has no prefix" is decided by the core's `prefixUse`, `hasPrefixes` and
 * `impliesDefault`, never by a comparison (`===`, `!==`, `case`) with `"always"`, `"as-needed"` or
 * `"prefix-and-default"` in `src/` (the vendored core excepted: its own gate covers it). The
 * gate walks every source file, so a new file is covered without a line here.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");

/** The core gate's pattern, as written there. */
const MODE = /"(always|as-needed|prefix-and-default|prefix-and-default)"/;
const COMPARISON = new RegExp(
  `(?:[!=]==\\s*${MODE.source})|(?:${MODE.source}\\s*[!=]==)|(?:case\\s+${MODE.source})`,
);

function comparisons(text: string): string[] {
  return text
    .split("\n")
    .map((code, i) => ({ code, line: i + 1 }))
    .filter(({ code }) => !/^\s*(\*|\/\/)/.test(code) && COMPARISON.test(code))
    .map(({ code, line }) => `${line}: ${code.trim()}`);
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "_vendor" ? [] : files(full);
    return full.endsWith(".ts") ? [full] : [];
  });
}

describe("mode strings are compared only in the core's policy", () => {
  it("no comparison with a mode string in the adapter's source", () => {
    const all = files(SRC);
    expect(all.length).toBeGreaterThan(20);
    const stray = all.flatMap((file) =>
      comparisons(readFileSync(file, "utf8")).map((c) => `${path.relative(SRC, file)}:${c}`),
    );
    expect(stray).toEqual([]);
  });

  it("the rule sees the planted shape of the bug", () => {
    expect(
      comparisons('  const shouldPrefix = localePrefix === "always" || locale !== d;\n'),
    ).toHaveLength(1);
    expect(comparisons('  case "as-needed":\n')).toHaveLength(1);
    expect(comparisons(' // localePrefix === "always" in a comment\n')).toEqual([]);
  });
});
