/**
 * The core table of routing contract 2.4 (design note A.1, steps 0–6) and the encoding
 * of 2.3, on literal maps, through the functions both adapters call.
 */
import { describe, expect, it } from "vitest";
import { compilePathnames, encodePath, resolvePath, slugLocale, toCanonical } from "../src/index";
import { prefixPath } from "./helpers/test-only";
import { toLocalized } from "./helpers/test-only";

const MAP = {
  "/about": { de: "/über-uns", uk: "/про-нас", fr: "/info" },
  "/info-page": { de: "/info" },
  "/team": {},
};
const c = compilePathnames(MAP, false)!;

describe("resolvePath: the 2.4 table on a literal map", () => {
  const rows: Array<
    [why: string, path: string, locale: string, page: string | undefined, via?: 1 | 2 | 3]
  > = [
    ["step 1: the locale's own value", "/info", "de", "/info-page", 1],
    ["step 1: the same value in another locale is another page", "/info", "fr", "/about", 1],
    ["step 1: a key the locale leaves untranslated", "/team", "de", "/team", 1],
    ["step 3: a key the locale displaces", "/about", "de", "/about", 2],
    ["step 5: another locale's value of one page", "/про-нас", "de", "/about", 3],
    ["step 5 with two pages: not in the map", "/info", "uk", undefined],
    ["step 6: off the map", "/contact", "de", undefined],
    ["readable input", "/über-uns", "de", "/about", 1],
    ["encoded input", "/%C3%BCber-uns", "de", "/about", 1],
    ["lower-case escapes", "/%c3%bcber-uns", "de", "/about", 1],
    ["Cyrillic encoded", "/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81", "uk", "/about", 1],
    ["one trailing slash is ignored", "/über-uns/", "de", "/about", 1],
    ["doubled slashes are collapsed", "//über-uns", "de", "/about", 1],
    ["case matters", "/About", "de", undefined],
    ["step 0: the root", "/", "de", undefined],
    ["no leading slash is no path", "info", "de", undefined],
  ];
  it.each(rows)("%s: %s in %s -> %s", (_why, path, locale, page, via) => {
    const r = resolvePath(c, path, locale);
    expect(r && r.key).toBe(page);
    if (r) expect(r).toEqual({ t: 0, key: page, captures: {}, via });
  });

  it("toCanonical keeps a trailing slash and returns an unmapped path as it is", () => {
    expect(toCanonical(c, "/über-uns/", "de")).toBe("/about/");
    expect(toCanonical(c, "/contact", "de")).toBe("/contact");
    expect(toCanonical(undefined, "/über-uns", "de")).toBe("/über-uns");
  });
});

describe("slugLocale", () => {
  it("names the one locale a value belongs to, none for a key or a shared value", () => {
    expect(slugLocale(c, "/про-нас")).toBe("uk");
    expect(slugLocale(c, "/%C3%BCber-uns")).toBe("de");
    expect(slugLocale(c, "/info")).toBeUndefined();
    expect(slugLocale(c, "/about")).toBeUndefined();
    expect(slugLocale(c, "/elsewhere")).toBeUndefined();
  });
});

describe("encoding (2.3)", () => {
  it("one form for readable, encoded and lower-case encoded input; a bad escape stays", () => {
    expect(encodePath("/über-uns")).toBe("/%C3%BCber-uns");
    expect(encodePath("/%c3%bcber-uns")).toBe("/%C3%BCber-uns");
    expect(encodePath("/a&b")).toBe("/a%26b");
    expect(encodePath("/%E0%A4%A")).toBe("/%E0%A4%A");
  });

  it("emits map values encoded", () => {
    expect(prefixPath(toLocalized(c, "/about", "uk"), "uk", "en", "as-needed")).toBe(
      "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81",
    );
    expect(toLocalized(c, "/about", "en")).toBe("/about");
  });
});
