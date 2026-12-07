/**
 * The README names what an app may read (the locale header, the cookie's default name, the
 * error codes) and what is internal: the transport header between the middleware and the
 * server (`x-comvi-domain`) and the inert link's DOM marker (`data-comvi-disabled`). It states
 * today's facts and promises nothing about a later release. SECURITY.md states the matcher
 * boundary: a client's `x-comvi-domain` is removed where the middleware runs, not on a path
 * the matcher skips.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const flat = (f: string) => readFileSync(join(__dirname, f), "utf8").replace(/\s+/g, " ");

it("the public names do not include the transport header or the DOM marker", () => {
  // The paragraph left the package README with the rest of the reference (rc.2).
  const readme = flat("../REFERENCE.md");
  const start = readme.indexOf("**What an app may read.**");
  expect(start).toBeGreaterThan(-1);
  const paragraph = readme.slice(start, readme.indexOf("**Caching.**"));
  for (const name of [
    "x-comvi-locale",
    "comvi_locale",
    "match on `error.code`, not on the sentence",
  ])
    expect(paragraph).toContain(name);
  expect(paragraph).not.toMatch(/x-comvi-domain[^.]*are public|request header `x-comvi-domain`,/);
  expect(paragraph).not.toMatch(/`data-comvi-disabled` attribute of an inert link,/);
  expect(paragraph).toMatch(/`x-comvi-domain`[^.]*`data-comvi-disabled`[^.]*internal/);
});

it("the page promises nothing about a later release", () => {
  for (const file of ["../README.md", "../REFERENCE.md"]) {
    const readme = flat(file);
    for (const phrase of ["compatibility promise", "kept compatible", "a minor release"])
      expect(readme, file).not.toContain(phrase);
  }
});

it("SECURITY.md says where a client's x-comvi-domain is removed, and what a skipped path reads", () => {
  const security = flat("../../../SECURITY.md");
  expect(security).not.toContain("A client's own `x-comvi-domain` request header is removed.");
  expect(security).toMatch(/x-comvi-domain[^.]*where the middleware runs/);
  expect(security).toMatch(/configured (domain|host)/);
});
