/**
 * The vendored locale-routing copy must equal its source byte for byte.
 *
 * `src/runtime/_vendor/*.ts` is generated and committed (see
 * `scripts/vendor-locale-routing.mjs`), which means the repo can hold two
 * versions of the same code. This is the gate that it cannot: edit either side
 * without regenerating and this fails, naming the command that fixes it. It walks
 * the SOURCE directory, so a new source file without a vendored copy fails too.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const SOURCE_DIR = resolve(__dirname, "../../locale-routing/src");
const VENDOR_DIR = resolve(__dirname, "../src/runtime/_vendor");
const REGENERATE = "pnpm --filter @comvi/nuxt vendor";

const files = readdirSync(SOURCE_DIR)
  .filter((name) => name.endsWith(".ts"))
  .map((name) => ({
    name,
    vendored: resolve(VENDOR_DIR, name === "index.ts" ? "locale-routing.ts" : name),
  }));

describe("vendored locale-routing", () => {
  it("vendors the entry and at least one sibling", () => {
    expect(files.map((f) => f.name)).toContain("index.ts");
    expect(files.length).toBeGreaterThan(1);
  });

  it.each(files)("$name is vendored byte for byte below the generated header", (file) => {
    expect(existsSync(file.vendored), `${file.name} has no vendored copy: run ${REGENERATE}`).toBe(
      true,
    );
    const vendored = readFileSync(file.vendored, "utf8");
    expect(vendored.startsWith(`// GENERATED from packages/locale-routing/src/${file.name}`)).toBe(
      true,
    );
    expect(vendored).toContain(REGENERATE);
    // The header is the leading run of `//` lines the generator prepends; no source
    // file opens with a `//` line, so nothing of it is stripped.
    const body = vendored.replace(/^(?:\/\/[^\n]*\n)+/, "");
    expect(
      body,
      `The vendored copy has drifted from packages/locale-routing/src/${file.name}. Run \`${REGENERATE}\` and commit the result.`,
    ).toBe(readFileSync(resolve(SOURCE_DIR, file.name), "utf8"));
  });

  it("holds no vendored file without a source", () => {
    const expected = new Set(files.map((f) => f.vendored));
    const stray = readdirSync(VENDOR_DIR)
      .map((name) => resolve(VENDOR_DIR, name))
      .filter((path) => !expected.has(path));
    expect(stray).toEqual([]);
  });
});
