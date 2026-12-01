// @vitest-environment node
/**
 * Lot C1-Next fix round item 9: the published declarations of `@comvi/next` say nothing is
 * coming "in a later 0.8 release" or works only "until then" for a feature that exists. The
 * inlined routing core (`dist/locale-routing`) is excluded: its `later` error text names the
 * options that do arrive later (domains, custom prefixes, trailing slash).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");
const declarations = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "locale-routing" ? [] : declarations(full);
    return e.name.endsWith(".d.ts") ? [full] : [];
  });

describe("published declarations", () => {
  it("name no later release and no 'until then'", () => {
    const files = declarations(dist);
    expect(files.length).toBeGreaterThan(5);
    const stale = files.flatMap((f) =>
      fs
        .readFileSync(f, "utf8")
        .split("\n")
        .filter((line) => /later 0\.8 release|until then/i.test(line))
        .map((line) => `${path.relative(dist, f)}: ${line.trim()}`),
    );
    expect(stale).toEqual([]);
  });
});
