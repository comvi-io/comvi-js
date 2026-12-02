/**
 * The compatibility promise names only what an app is meant to read: the transport header
 * between the middleware and the server (`x-comvi-domain`) and the inert link's DOM marker
 * (`data-comvi-disabled`) are internal. SECURITY.md states the matcher boundary: a client's
 * `x-comvi-domain` is removed where the middleware runs, not on a path the matcher skips.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const flat = (f: string) => readFileSync(join(__dirname, f), "utf8").replace(/\s+/g, " ");

it("the promise does not freeze the transport header or the DOM marker", () => {
  const readme = flat("../README.md");
  const promise = readme.slice(
    readme.indexOf("**What stays stable"),
    readme.indexOf("**Caching.**"),
  );
  expect(promise).toContain("x-comvi-locale");
  expect(promise).not.toMatch(/x-comvi-domain[^.]*are public|request header `x-comvi-domain`,/);
  expect(promise).not.toMatch(/`data-comvi-disabled` attribute of an inert link,/);
  expect(promise).toMatch(/`x-comvi-domain`[^.]*internal/);
});

it("SECURITY.md says where a client's x-comvi-domain is removed, and what a skipped path reads", () => {
  const security = flat("../../../SECURITY.md");
  expect(security).not.toContain("A client's own `x-comvi-domain` request header is removed.");
  expect(security).toMatch(/x-comvi-domain[^.]*where the middleware runs/);
  expect(security).toMatch(/configured (domain|host)/);
});
