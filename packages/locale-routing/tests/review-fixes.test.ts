/**
 * The review round of the pathnames core (lot B1r): one block per finding, each seen red
 * before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalOf,
  compilePathnames,
  pathOf,
  resolveHref,
  resolvePath,
  validatePathnames,
  type Captures,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const compiled = (map: PathnamesMap, emptyRest: boolean) => {
  validatePathnames(map, LOCALES, "@comvi/test", { emptyRest });
  return compilePathnames(map, emptyRest)!;
};
const read = (c: ReturnType<typeof compiled>, path: string, locale: string) => {
  const r = resolvePath(c, path, locale);
  return r && r.t === 0 ? { key: r.key, captures: { ...r.captures } } : r;
};

describe("1. captures are prototype-safe", () => {
  // Names an object inherits: read as a capture they were a function (`constructor`) or
  // the prototype (`__proto__`); assigned, `__proto__` was lost.
  const NAMES = ["constructor", "__proto__", "toString"];

  for (const name of NAMES) {
    it(`Next: an optional catch-all named ${name}, absent and present`, () => {
      const c = compiled({ [`/docs/[[...${name}]]`]: { de: `/doku/[[...${name}]]` } }, false);
      expect(read(c, "/docs", "en")).toEqual({ key: `/docs/[[...${name}]]`, captures: {} });
      expect(read(c, "/doku/a/b", "de")).toEqual({
        key: `/docs/[[...${name}]]`,
        captures: { [name]: ["a", "b"] },
      });
      const ref = resolveHref(c, "/docs")!;
      expect(pathOf(c, ref, "de")).toBe("/doku");
      expect(canonicalOf(c, ref)).toBe("/docs");
    });

    it(`Next: a scalar [${name}], kept when present`, () => {
      const c = compiled({ [`/a/[${name}]`]: { de: `/b/[${name}]` } }, false);
      const r = read(c, "/b/q", "de") as { key: string; captures: Captures };
      expect(Object.prototype.hasOwnProperty.call(r.captures, name)).toBe(true);
      expect(r.captures[name]).toBe("q");
      expect(pathOf(c, r, "en")).toBe("/a/q");
    });

    it(`Nuxt: [[${name}]] and [...${name}], absent and present`, () => {
      const c = compiled(
        { [`/p/[[${name}]]`]: { de: `/q/[[${name}]]` }, [`/r/[...${name}]`]: {} },
        true,
      );
      expect(read(c, "/q", "de")).toEqual({ key: `/p/[[${name}]]`, captures: {} });
      expect(read(c, "/q/z", "de")).toEqual({ key: `/p/[[${name}]]`, captures: { [name]: "z" } });
      expect(read(c, "/r", "en")).toEqual({ key: `/r/[...${name}]`, captures: {} });
      expect(read(c, "/r/x/y", "en")).toEqual({
        key: `/r/[...${name}]`,
        captures: { [name]: ["x", "y"] },
      });
    });
  }

  it("a supplied PageRef is read by own properties: inherited names are absent", () => {
    const c = compiled({ "/docs/[[...constructor]]": {}, "/t/[[...toString]]": {} }, false);
    expect(pathOf(c, { key: "/docs/[[...constructor]]", captures: {} }, "de")).toBe("/docs");
    expect(canonicalOf(c, { key: "/t/[[...toString]]", captures: {} })).toBe("/t");
  });
});
