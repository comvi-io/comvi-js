import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTING_ERRORS } from "@comvi/locale-routing";
import { RESERVED_SEGMENT } from "../src/routing/reserved";

/**
 * The production build of `@comvi/next` reports a configuration error by its code
 * (`[@comvi/next] \`pathname\` (unknown_key).`); the README lists every code with its
 * sentence (review item 13). The table is read from the README and compared with the
 * exported table, so a new code or a changed sentence cannot be left out.
 */
describe("README: routing configuration error codes", () => {
  it("lists exactly the codes of ROUTING_ERRORS, each with its sentence", () => {
    const readme = fs.readFileSync(path.resolve(__dirname, "../README.md"), "utf8");
    const rows = Object.fromEntries(
      [...readme.matchAll(/^\| `([a-z_]+)` +\| (.+?) *\|$/gm)].map((m) => [m[1], m[2]!.trim()]),
    );
    const expected = Object.fromEntries(
      // (`reserved_segment` is this package's own code)
      Object.entries({ ...ROUTING_ERRORS, reserved_segment: RESERVED_SEGMENT }).map(
        ([code, text]) => [code, text.replace(/\|/g, "\\|")],
      ),
    );
    expect(rows).toEqual(expected);
  });
});
