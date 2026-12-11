import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTING_ERRORS } from "@comvi/locale-routing";
import { RESERVED_SEGMENT } from "../src/routing/reserved";

/**
 * The production build of `@comvi/next` reports a configuration error by its code
 * (`[@comvi/next] \`pathname\` (unknown_key).`); the README lists every code with its
 * sentence. The table is read from the README and compared with the
 * exported table, so a new code or a changed sentence cannot be left out. A cell is compared
 * as it renders: Markdown backslash escapes (Prettier writes "\\_" and "\\*", a table cell
 * needs "\\|") are removed first.
 */
describe("REFERENCE.md: routing configuration error codes", () => {
  it("lists exactly the codes of ROUTING_ERRORS, each with its sentence", () => {
    const readme = fs.readFileSync(path.resolve(__dirname, "../REFERENCE.md"), "utf8");
    const matches = [...readme.matchAll(/^\| `([a-z_]+)` +\| (.+?) *\|$/gm)];
    const rows = Object.fromEntries(
      matches.map((m) => [m[1], m[2]!.trim().replace(/\\([!-/:-@[-`{-~])/g, "$1")]),
    );
    // (`reserved_segment` is this package's own code)
    const expected = { ...ROUTING_ERRORS, reserved_segment: RESERVED_SEGMENT };
    expect(rows).toEqual(expected);
    // One row per code: a second row of a code (whose sentence the comparison above would not
    // see, the last row winning) fails.
    const codes = matches.map((m) => m[1]);
    expect(codes.filter((c, i) => codes.indexOf(c) !== i)).toEqual([]);
    expect(codes.length).toBe(Object.keys(expected).length);
  });
});
