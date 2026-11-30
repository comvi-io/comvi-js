import { readdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { describe, it, expect } from "vitest";

const SRC_DIR = resolve(__dirname, "../src");

function collectTsFiles(dir: string, exclude: string[] = []): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath, exclude));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      if (!exclude.some((ex) => fullPath.includes(ex))) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

describe("defaults drift guard", () => {
  // The vendored locale-routing copy is where the routing defaults live.
  const files = collectTsFiles(SRC_DIR, ["_vendor", "types.ts"]);

  it('no source file (except the vendored locale-routing) hardcodes the cookie name "comvi_locale"', () => {
    const hits = files.filter((f) => readFileSync(f, "utf8").includes('"comvi_locale"'));
    expect(hits, `Found hardcoded "comvi_locale" in: ${hits.join(", ")}`).toHaveLength(0);
  });

  it("no source file (except the vendored locale-routing) hardcodes the cookieMaxAge formula 365 * 24 * 60 * 60", () => {
    const hits = files.filter((f) => readFileSync(f, "utf8").includes("365 * 24 * 60 * 60"));
    expect(hits, `Found hardcoded 365 * 24 * 60 * 60 in: ${hits.join(", ")}`).toHaveLength(0);
  });
});
