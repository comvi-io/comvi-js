/**
 * Every public export of every `@comvi/next` entry has a doc comment in the BUILT declarations
 * (review R2c S6: `alternateLinks` shipped without one, its JSDoc sat above a `declare const`).
 * Walked from the package's own `exports` map and the TypeScript checker's view of each entry's
 * `types` file, never from a list of names: a new export without a comment fails here.
 *
 * The one list: {@link DOCUMENTED_ELSEWHERE}, re-exports whose declaration (and so their doc
 * comment) belongs to another package or another owner in this round (the core and the React
 * binding, `src/client`). It must equal what is still undocumented: it can only shrink.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const require = createRequire(path.join(ROOT, "package.json"));
const ts = require("typescript") as typeof import("typescript");
const pkg = require("./package.json") as { exports: Record<string, { types: string }> };

/**
 * Review R (02.12.2026): undocumented exports whose declaration is the core library's or the
 * React binding's (or `src/client`, the core-library executor's this round); each is removed
 * here when its doc comment lands there.
 */
const DOCUMENTED_ELSEWHERE = new Set([
  "createI18n",
  "formatCurrency",
  "formatDateRange",
  "formatList",
  "Formatters",
  "ApiOptions",
  "CatalogStoreOptions",
  "CdnOptions",
  "DetectOptions",
  "DetectSource",
  "PersistOptions",
  "I18n",
  "I18nError",
  "I18nOptions",
  "OnError",
  "I18nClientOptionsProps",
]);

describe("every public export of the built entries has a doc comment", () => {
  const entries = Object.entries(pkg.exports).map(([key, value]) => [
    key,
    path.join(ROOT, value.types),
  ]);
  const program = ts.createProgram(
    entries.map(([, file]) => file!),
    { strict: true, skipLibCheck: true, noEmit: true },
  );
  const checker = program.getTypeChecker();

  it.each(entries)("%s", (_key, file) => {
    const source = program.getSourceFile(file!)!;
    const module = checker.getSymbolAtLocation(source)!;
    const missing: string[] = [];
    let count = 0;
    for (const exported of checker.getExportsOfModule(module)) {
      count++;
      const symbol =
        exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      const text = ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
      if (!text) missing.push(exported.name);
    }
    expect(count).toBeGreaterThan(0);
    const own = missing.filter((name) => !DOCUMENTED_ELSEWHERE.has(name));
    expect(own.join(", "), `exports without a doc comment in ${path.relative(ROOT, file!)}`).toBe(
      "",
    );
  });

  it("the list of exports documented elsewhere is exactly what is still undocumented (it only shrinks)", () => {
    const missing = new Set<string>();
    for (const [, file] of entries) {
      const module = checker.getSymbolAtLocation(program.getSourceFile(file!)!)!;
      for (const exported of checker.getExportsOfModule(module)) {
        const symbol =
          exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
        if (!ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim())
          missing.add(exported.name);
      }
    }
    expect([...DOCUMENTED_ELSEWHERE].filter((n) => !missing.has(n))).toEqual([]);
  });
});
