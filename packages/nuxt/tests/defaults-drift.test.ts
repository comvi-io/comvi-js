import { readdirSync, readFileSync } from "node:fs";
import { resolve, join, relative, sep } from "node:path";
import { describe, it, expect } from "vitest";

const SRC_DIR = resolve(__dirname, "../src");

function collectTsFiles(dir: string, exclude: string[] = []): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath, exclude));
    } else if (entry.isFile() && /\.(ts|vue)$/.test(entry.name)) {
      // Excluded by exact path from src, never by a part of a name.
      if (!exclude.includes(relative(SRC_DIR, fullPath).split(sep).join("/"))) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

describe("defaults drift guard", () => {
  // The vendored locale-routing copy is where the routing defaults live; the module's option
  // types document them. Those two files only.
  const files = collectTsFiles(SRC_DIR, ["runtime/_vendor/locale-routing.ts", "types.ts"]);

  it("no source file (except the vendored locale-routing) hardcodes the cookie name comvi_locale, in any quoting", () => {
    // Double, single or backtick quotes, or inside a template literal.
    const hits = files.filter((f) =>
      /["'`]comvi_locale["'`]|comvi_locale=/.test(readFileSync(f, "utf8")),
    );
    expect(hits, `Found hardcoded comvi_locale in: ${hits.join(", ")}`).toHaveLength(0);
  });

  it("no source file (except the vendored locale-routing) hardcodes the cookieMaxAge formula 365 * 24 * 60 * 60", () => {
    const hits = files.filter((f) =>
      /365\s*\*\s*24\s*\*\s*60\s*\*\s*60/.test(readFileSync(f, "utf8")),
    );
    expect(hits, `Found hardcoded 365 * 24 * 60 * 60 in: ${hits.join(", ")}`).toHaveLength(0);
  });
});
