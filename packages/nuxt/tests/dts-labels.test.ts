/**
 * The adapter's doc comments reach published declarations and editor hovers: they explain the
 * API, never the project's process (lot, review, fix round, contract section numbers). The
 * repo's `check:dts-internal-refs` scans the packed `.d.ts`; this gate covers every doc comment
 * of the adapter's source (the vendored core is the core's own gate), walked, not listed.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");
export const LABEL =
  /\blot\b|\breview [A-Z]?[0-9]|\bcontract [0-9]|\bcore request|\bfix round|\bthe brief\b|\b[A-D][0-9]\b/;

export function labelled(text: string): string[] {
  return [...text.matchAll(/\/\*\*[\s\S]*?\*\//g)]
    .filter((m) => LABEL.test(m[0]))
    .map((m) =>
      m[0]
        .split("\n")
        .find((l) => LABEL.test(l))!
        .trim(),
    );
}

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "_vendor" ? [] : files(full);
    return /\.ts$/.test(name) ? [full] : [];
  });

describe("doc comments name no process labels", () => {
  it("every doc comment of src (the vendored core aside)", () => {
    const all = files(SRC);
    expect(all.length).toBeGreaterThan(20);
    expect(
      all.flatMap((f) =>
        labelled(readFileSync(f, "utf8")).map((l) => `${path.relative(SRC, f)}: ${l}`),
      ),
    ).toEqual([]);
  });

  it("sees the planted shapes", () => {
    for (const planted of [
      "/** x (lot D1) */",
      "/** fix round A1 */",
      "/** routing contract 5.4 */",
      "/** (review N7) */",
      "/** item D1 */",
    ])
      expect(labelled(planted)).toHaveLength(1);
    expect(labelled("/** a plain sentence about 5 locales */")).toEqual([]);
  });
});
