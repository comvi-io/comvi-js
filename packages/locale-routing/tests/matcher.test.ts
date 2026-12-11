/**
 * The matcher on templates (design note A.1, B.2–B.6, F.2 #3–#10, #22): who wins where
 * records overlap, the canonical owner and the fixed point, captures as wire bytes.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalOf,
  compilePathnames,
  pathOf,
  resolveHref,
  resolvePath,
  routingWork,
  slugLocale,
  toCanonical,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";
import { toLocalized } from "./helpers/test-only";

const LOCALES = ["en", "de", "fr"];
/** A map the validator accepts for the grammar, compiled. */
const compiled = (map: PathnamesMap, emptyRest = false, unprefixed?: string[]) => {
  validatePathnames(map, LOCALES, "@comvi/next", { emptyRest, unprefixed });
  return compilePathnames(map, emptyRest)!;
};
/** `unprefixed`: `U`, the locales of the one unprefixed route table (all under `never`). */
const read = (
  c: ReturnType<typeof compiled>,
  path: string,
  locale: string,
  unprefixed?: string[],
) => {
  const r = resolvePath(c, path, locale, unprefixed);
  return r && r.t === 0 ? { key: r.key, captures: r.captures, via: r.via } : undefined;
};

describe("B.2 accepted overlaps: the winner at a shared URL", () => {
  it.each([
    [
      "literal over template",
      { "/blog/new": {}, "/blog/[slug]": {} },
      false,
      "/blog/new",
      "/blog/new",
    ],
    [
      "the template elsewhere",
      { "/blog/new": {}, "/blog/[slug]": {} },
      false,
      "/blog/x",
      "/blog/[slug]",
    ],
    [
      "deeper page over a catch-all",
      { "/shop/product/[id]": {}, "/shop/[...path]": {} },
      false,
      "/shop/product/7",
      "/shop/product/[id]",
    ],
    [
      "the catch-all elsewhere",
      { "/shop/product/[id]": {}, "/shop/[...path]": {} },
      false,
      "/shop/product/7/x",
      "/shop/[...path]",
    ],
    [
      "a translated page over a root catch-all",
      { "/[...slug]": {}, "/blog/[slug]": { de: "/artikel/[slug]" } },
      true,
      "/blog/x",
      "/blog/[slug]",
    ],
    [
      "the exact parent of a catch-all that can be empty (Next)",
      { "/p": {}, "/p/[[...xs]]": {} },
      false,
      "/p",
      "/p",
    ],
    [
      "the parent's catch-all below it (Next)",
      { "/p": {}, "/p/[[...xs]]": {} },
      false,
      "/p/a/b",
      "/p/[[...xs]]",
    ],
    [
      "the exact parent of a catch-all (Nuxt)",
      { "/docs": {}, "/docs/[...path]": {} },
      true,
      "/docs",
      "/docs",
    ],
    [
      "crossing: the first differing position decides",
      { "/y/[b]": {}, "/[a]/x": {} },
      false,
      "/y/x",
      "/y/[b]",
    ],
    [
      "a param over an optional (Nuxt)",
      { "/p/[id]": {}, "/p/[[id]]": {} },
      true,
      "/p/7",
      "/p/[id]",
    ],
    [
      "the optional keeps the bare path (Nuxt)",
      { "/p/[id]": {}, "/p/[[id]]": {} },
      true,
      "/p",
      "/p/[[id]]",
    ],
  ] as const)("%s", (_why, map, emptyRest, path, key) => {
    expect(read(compiled(map, emptyRest), path, "en")?.key).toBe(key);
  });
});

describe("captures", () => {
  const c = compiled({ "/blog/[slug]": { de: "/artikel/[slug]" }, "/docs/[...path]": {} });

  it("a parameter, a rest as an array, wire bytes unchanged (F.2 #9)", () => {
    expect(read(c, "/artikel/a%2Fb", "de")).toEqual({
      key: "/blog/[slug]",
      captures: { slug: "a%2Fb" },
      via: 1,
    });
    expect(read(c, "/docs/a/%c3%bc", "de")).toEqual({
      key: "/docs/[...path]",
      captures: { path: ["a", "%c3%bc"] },
      via: 1,
    });
    expect(pathOf(c, { key: "/blog/[slug]", captures: { slug: "a%2Fb" } }, "de")).toBe(
      "/artikel/a%2Fb",
    );
    expect(canonicalOf(c, { key: "/docs/[...path]", captures: { path: ["a", "b"] } })).toBe(
      "/docs/a/b",
    );
  });

  it("an absent tail has no key, and fills to nothing", () => {
    const n = compiled({ "/docs/[...path]": { de: "/doku/[...path]" } }, true);
    expect(read(n, "/doku", "de")).toEqual({ key: "/docs/[...path]", captures: {}, via: 1 });
    expect(pathOf(n, { key: "/docs/[...path]", captures: {} }, "de")).toBe("/doku");
  });

  it("F.2 #22: `[...x]` is one or more in Next, zero or more in Nuxt", () => {
    const map = { "/docs/[...path]": {} };
    expect(read(compiled(map, false), "/docs", "en")).toBeUndefined();
    expect(read(compiled(map, true), "/docs", "en")?.key).toBe("/docs/[...path]");
    expect(compilePathnames(map, false)).not.toBe(compilePathnames(map, true));
  });
});

describe("the table, with templates", () => {
  const c = compiled({
    "/blog/[s]": { de: "/artikel/[s]", fr: "/article/[s]" },
    "/artikel/neu": { de: "/sonder" },
    "/about": { fr: "/a-propos" },
  });

  it("a displaced key under another page's template: the locale's records first (B.2)", () => {
    expect(read(c, "/artikel/neu", "de")).toEqual({
      key: "/blog/[s]",
      captures: { s: "neu" },
      via: 1,
    });
    expect(read(c, "/artikel/neu", "en")).toEqual({ key: "/artikel/neu", captures: {}, via: 1 });
    expect(read(c, "/sonder", "de")).toEqual({ key: "/artikel/neu", captures: {}, via: 1 });
  });

  it("a displaced template key redirects into the locale", () => {
    expect(read(c, "/blog/x", "de")).toEqual({ key: "/blog/[s]", captures: { s: "x" }, via: 2 });
  });

  it("F.2 #5: another locale's template is not tried on a prefixed request; its literal of one page is", () => {
    expect(read(c, "/article/x", "de")).toBeUndefined();
    expect(read(c, "/a-propos", "de")).toEqual({ key: "/about", captures: {}, via: 3 });
  });

  it("F.2 #5: a foreign literal two pages share passes through", () => {
    const two = compiled({ "/a": { de: "/x" }, "/b": { fr: "/x" } });
    expect(read(two, "/x", "en")).toBeUndefined();
  });

  it("step 4: on a shared table another locale's template is read (F.2 #25)", () => {
    const never = compiled({ "/blog/[s]": { de: "/artikel/[s]" } }, false, LOCALES);
    expect(read(never, "/artikel/x", "en", LOCALES)).toEqual({
      key: "/blog/[s]",
      captures: { s: "x" },
      via: 3,
    });
    expect(pathOf(never, { key: "/blog/[s]", captures: { s: "x" } }, "en")).toBe("/blog/x");
    expect(read(never, "/artikel/x", "en")).toBeUndefined();
    expect(slugLocale(never, "/artikel/x")).toBe("de");
    expect(slugLocale(never, "/blog/x")).toBeUndefined();
  });

  it("case matters: an upper-case slug is a slug, not the literal sibling (F.2 #23)", () => {
    const sib = compiled({
      "/blog/[s]": { de: "/artikel/[s]" },
      "/blog/new": { de: "/artikel/neu" },
    });
    expect(read(sib, "/artikel/NEU", "de")).toEqual({
      key: "/blog/[s]",
      captures: { s: "NEU" },
      via: 1,
    });
    expect(read(sib, "/artikel/neu", "de")?.key).toBe("/blog/new");
  });
});

describe("B.3: the canonical owner and the fixed point", () => {
  const c = compiled({ "/news/[id]": { de: "/neu/[id]" }, "/news/sale": { de: "/rabatt" } });

  it.each([
    ["/neu/sale", "de", { key: "/news/sale", captures: {}, via: 2 }, "/rabatt"],
    ["/news/sale", "de", { key: "/news/sale", captures: {}, via: 2 }, "/rabatt"],
    ["/neu/x", "de", { key: "/news/[id]", captures: { id: "x" }, via: 1 }, "/neu/x"],
    ["/news/x", "en", { key: "/news/[id]", captures: { id: "x" }, via: 1 }, "/news/x"],
  ] as const)("%s in %s", (path, locale, expected, publicPath) => {
    const r = read(c, path, locale);
    expect(r).toEqual(expected);
    expect(pathOf(c, r!, locale)).toBe(publicPath);
  });

  it("a chain of owners ends at the fixed point in one call, below the bound", () => {
    // /a/[x]/[y] -> de /r/[x]/[y]; /a/b/[y] -> de /s/b/[y]; /a/b/c -> de /t.
    // /de/r/b/c: the first page; its canonical /a/b/c belongs to the literal page.
    const chain = compiled({
      "/a/[x]/[y]": { de: "/r/[x]/[y]" },
      "/a/b/[y]": { de: "/s/b/[y]" },
      "/a/b/c": { de: "/t" },
    });
    const capped = routingWork.capped;
    expect(read(chain, "/r/b/c", "de")).toEqual({ key: "/a/b/c", captures: {}, via: 2 });
    expect(read(chain, "/r/b/z", "de")).toEqual({ key: "/a/b/[y]", captures: { y: "z" }, via: 2 });
    expect(routingWork.capped).toBe(capped);
  });

  it("a displaced key whose localized path another page wins: the public winner, in one call", () => {
    const lit = compiled({
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/blog/new": { de: "/artikel/neu" },
    });
    // /de/blog/neu: the key, slug "neu"; its German path /artikel/neu is the literal page's.
    expect(read(lit, "/blog/neu", "de")).toEqual({ key: "/blog/new", captures: {}, via: 2 });
  });

  it("E1: a localized path a higher-ranked record of another page also matches", () => {
    const lit = compiled({
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/blog/new": { de: "/artikel/neu" },
    });
    const url = pathOf(lit, { key: "/blog/[slug]", captures: { slug: "neu" } }, "de")!;
    expect(read(lit, url, "de")?.key).toBe("/blog/new");
    const pat = compiled({
      "/archive/[...xs]": { de: "/p/[...xs]" },
      "/article/[id]": { de: "/p/[id]" },
    });
    expect(
      read(pat, pathOf(pat, { key: "/archive/[...xs]", captures: { xs: ["42"] } }, "de")!, "de")
        ?.key,
    ).toBe("/article/[id]");
    const parent = compiled({
      "/archive/[[...xs]]": { de: "/p/[[...xs]]" },
      "/support": { de: "/p" },
    });
    expect(
      read(parent, pathOf(parent, { key: "/archive/[[...xs]]", captures: {} }, "de")!, "de")?.key,
    ).toBe("/support");
  });
});

describe("the root, slashes, encoding (F.2 #8, #10)", () => {
  it("`/` is never resolved, with a root catch-all key in the map", () => {
    const c = compiled({ "/[[...all]]": {} });
    expect(read(c, "/", "en")).toBeUndefined();
    expect(resolveHref(c, "/")).toBeUndefined();
    expect(read(c, "/x", "en")?.key).toBe("/[[...all]]");
  });

  it("a trailing slash does not change the page", () => {
    const c = compiled({ "/blog/[s]": { de: "/artikel/[s]" } });
    expect(read(c, "/artikel/x/", "de")).toEqual(read(c, "/artikel/x", "de"));
    expect(toCanonical(c, "/artikel/x/", "de")).toBe("/blog/x/");
  });

  it("Cyrillic and umlaut literals in templates: both hex cases match, output is encoded", () => {
    const c = compiled({ "/blog/[s]": { de: "/über/[s]", fr: "/статті/[s]" } });
    for (const path of ["/%C3%BCber/x", "/%c3%bcber/x", "/über/x"]) {
      expect(read(c, path, "de")?.key).toBe("/blog/[s]");
    }
    expect(read(c, "/%d1%81%d1%82%d0%b0%d1%82%d1%82%d1%96/x", "fr")?.key).toBe("/blog/[s]");
    expect(toLocalized(c, "/blog/x", "de")).toBe("/%C3%BCber/x");
  });
});

describe("resolveHref: an href the app wrote", () => {
  const c = compiled({
    "/blog/[s]": { de: "/artikel/[s]" },
    "/about": { de: "/ueber-uns", fr: "/a-propos" },
  });
  it("keys first, then a literal of one page in any locale; a foreign template never", () => {
    expect(resolveHref(c, "/blog/x")).toEqual({ key: "/blog/[s]", captures: { s: "x" } });
    expect(resolveHref(c, "/a-propos")).toEqual({ key: "/about", captures: {} });
    expect(resolveHref(c, "/artikel/x")).toBeUndefined();
    expect(toLocalized(c, "/ueber-uns", "fr")).toBe("/a-propos");
    expect(toLocalized(c, "/blog/x", "de")).toBe("/artikel/x");
    expect(toLocalized(c, "/elsewhere", "de")).toBe("/elsewhere");
  });
});
