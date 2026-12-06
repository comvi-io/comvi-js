// @vitest-environment node
/**
 * O10: the Comvi-only client behaviour is opt-in by import. `<MapCookieRule>` (the map's cookie
 * rule and the path tracker), `<CanonicalPath>` (the canonical replace) and `<LocaleParams>` are
 * their own modules; the default client path of `@comvi/next/navigation` (the routed boundary,
 * `<Link>`, the navigation hooks: the core and the switch) imports none of them, statically or
 * dynamically, in either build family. Read on the BUILT files an app's bundler resolves.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");

/** The relative imports of a built module (static, re-exports and dynamic). */
const importsOf = (file: string): string[] =>
  [
    ...fs
      .readFileSync(file, "utf8")
      .matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g),
  ].map((m) => path.resolve(path.dirname(file), m[1]!));

/** Every module `entries` reach through relative imports. */
export function closure(entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const todo = [...entries];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    todo.push(...importsOf(file));
  }
  return seen;
}

const OPT_INS = ["client/MapCookieRule", "routing/CanonicalPath", "routing/LocaleParams"];
const DEFAULT_PATH = ["routing/Boundary", "routing/Link", "routing/hooks", "routing/context"];

describe("O10: the default client path imports none of the opt-in modules", () => {
  for (const family of ["", ".dev"]) {
    it(`${family || "production"}: Boundary, Link, the hooks and the provider`, () => {
      const reached = [...closure(DEFAULT_PATH.map((m) => path.join(dist, `${m}${family}.js`)))];
      expect(reached.length).toBeGreaterThan(DEFAULT_PATH.length);
      const leaked = OPT_INS.filter((m) => reached.includes(path.join(dist, `${m}${family}.js`)));
      expect(leaked).toEqual([]);
    });
  }

  it("the opt-ins are exported from @comvi/next/navigation, both conditions", async () => {
    for (const entry of ["navigation.js", "navigation.server.js"]) {
      const names = Object.keys(await import(path.join(dist, entry)));
      expect(names).toEqual(expect.arrayContaining(["MapCookieRule", "CanonicalPath", "LocaleParams"]));
    }
  });
});
