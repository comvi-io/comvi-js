/**
 * Review R2d S9: the parity record names every build code of the module (a walk of the table,
 * not a list written here), and the README's build errors do too.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { NUXT_ROUTE_ERRORS } from "../src/routes";

const PARITY = readFileSync(resolve(__dirname, "../../../docs/design/next-nuxt-parity.md"), "utf8");
// The build errors left the package README with the rest of the reference (rc.2).
const README = readFileSync(resolve(__dirname, "../REFERENCE.md"), "utf8");

it.each(Object.keys(NUXT_ROUTE_ERRORS))("the parity record and the README name `%s`", (code) => {
  expect(PARITY).toContain("`" + code + "`");
  expect(README).toContain("`" + code + "`");
});
