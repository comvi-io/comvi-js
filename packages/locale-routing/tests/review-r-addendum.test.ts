/**
 * The tests review's survivors in the routing core (review R3, 02.12.2026): each kills a mutant
 * the mutation sample left alive (p14, p22, a04, d05).
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  compilePathnames,
  domainDestOf,
  pathIn,
  resolveHref,
  validatePathnames,
} from "../src/index";

describe("p14: pathIn counts a URL only when it reads back as the same page with the same captures", () => {
  const c = compilePathnames({ "/docs/[...path]": {} }, false)!;
  it("an empty segment in a catch-all reads back as other captures: no URL", () => {
    expect(pathIn(c, { key: "/docs/[...path]", captures: { path: ["a", "", "b"] } }, "en")).toBe(
      undefined,
    );
    expect(pathIn(c, { key: "/docs/[...path]", captures: { path: ["a", "b"] } }, "en")).toBe(
      "/docs/a/b",
    );
  });
});

describe("p22: a literal value two pages own names neither (written as it is)", () => {
  it("resolveHref is undefined; one owner resolves", () => {
    const c = compilePathnames({ "/blog/x": { de: "/b" }, "/news/x": { de: "/b" } }, false)!;
    expect(resolveHref(c, "/b")).toBeUndefined();
    const one = compilePathnames({ "/blog/x": { de: "/b" } }, false)!;
    expect(resolveHref(one, "/b")).toEqual({ key: "/blog/x", captures: {} });
  });
});

describe("a04: under never with domains the URL two locales share goes to the domain's default, whatever the order of locales", () => {
  it("the non-default listed first", () => {
    const locales = ["uk", "en", "de"];
    const domains = [
      { domain: "a.test", defaultLocale: "en", locales: ["uk", "en"] },
      { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    ];
    const map = { "/about": {} };
    validatePathnames(map, locales, "@comvi/next", { emptyRest: false, unprefixed: locales });
    const c = compilePathnames(map, false)!;
    const out = alternatesOf(
      c,
      { locales, defaultLocale: "en", localePrefix: "never" },
      { key: "/about", captures: {} },
      "en",
      true,
      undefined,
      domainDestOf(domains, "en", "a.test", "https:"),
    );
    expect(out.languages).toEqual({
      en: "https://a.test/about",
      de: "https://b.test/about",
      "x-default": "https://a.test/about",
    });
  });
});

describe("d05: a domain written in upper case gives lower-case absolute URLs", () => {
  it("the origin of a home", () => {
    const destOf = domainDestOf(
      [
        { domain: "A.Test", defaultLocale: "en", locales: ["en"] },
        { domain: "B.Test", defaultLocale: "de", locales: ["de"] },
      ],
      "en",
      "a.test",
      "https:",
    );
    expect(destOf("de", 2).o).toBe("https://b.test");
  });
});
