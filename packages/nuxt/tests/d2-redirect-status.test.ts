/**
 * Routing contract 5.9 in `@comvi/nuxt` (lot D2): every redirect of the runtime goes through the
 * core's `redirectStatus` (the shared matrix runs each class). A source gate: no runtime file
 * names a redirect status of its own.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RUNTIME = join(__dirname, "../src/runtime");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "_vendor") return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });

describe("source gate: a redirect status comes only from redirectStatus", () => {
  it("no runtime file writes a status literal, sendRedirect or setResponseStatus", () => {
    const found: string[] = [];
    for (const file of files(RUNTIME)) {
      // Code only: comments may name a status.
      const text = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
      for (const pattern of [
        /redirectCode\s*:\s*\d/,
        /sendRedirect\s*\(/,
        /setResponseStatus\s*\(\s*[^,)]*,\s*30\d/,
        /navigateTo\s*\([^)]*,\s*30\d/,
        /\b30[1278]\b/,
      ])
        if (pattern.test(text)) found.push(`${relative(RUNTIME, file)}: ${pattern}`);
    }
    expect(found).toEqual([]);
  });

  it("the middleware asks redirectStatus", () => {
    const text = readFileSync(join(RUNTIME, "middleware/i18n.global.ts"), "utf8");
    expect(text).toMatch(/redirectStatus\(/);
  });
});
