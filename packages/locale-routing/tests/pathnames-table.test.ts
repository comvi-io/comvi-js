/**
 * The core table of routing contract 2.4 (rows 1–4) and the encoding of 2.3,
 * on the shared functions both adapters call.
 */
import { describe, expect, it } from "vitest";
import { buildLocalizedPath, encodePath, resolvePathname, slugLocale } from "../src/index";

const MAP = {
  "/about": { de: "/über-uns", uk: "/про-нас", fr: "/info" },
  "/info-page": { de: "/info" },
  "/team": {},
};

describe("resolvePathname: the 2.4 table", () => {
  const rows: Array<[why: string, path: string, locale: string, page: string | undefined]> = [
    ["row 1: the locale's own value", "/info", "de", "/info-page"],
    ["row 1: the same value in another locale is another page", "/info", "fr", "/about"],
    ["row 2: a key in a locale with another value", "/about", "de", "/about"],
    ["row 2a: a key in a locale without a value", "/team", "de", "/team"],
    ["row 3: another locale's value of one page", "/про-нас", "de", "/about"],
    ["row 3 with two pages falls to row 4", "/info", "uk", undefined],
    ["row 4: off the map", "/contact", "de", undefined],
    ["readable input", "/über-uns", "de", "/about"],
    ["encoded input", "/%C3%BCber-uns", "de", "/about"],
    ["lower-case escapes", "/%c3%bcber-uns", "de", "/about"],
    ["Cyrillic encoded", "/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81", "uk", "/about"],
    ["a trailing slash is kept", "/über-uns/", "de", "/about/"],
    ["doubled slashes are collapsed", "//über-uns", "de", "/about"],
    ["case matters", "/About", "de", undefined],
    ["the root is off the map", "/", "de", undefined],
  ];
  it.each(rows)("%s: %s in %s -> %s", (_why, path, locale, page) => {
    expect(resolvePathname(path, locale, MAP)).toBe(page);
  });
});

describe("slugLocale", () => {
  it("names the one locale a value belongs to, none for a key or a shared value", () => {
    expect(slugLocale("/про-нас", MAP)).toBe("uk");
    expect(slugLocale("/%C3%BCber-uns", MAP)).toBe("de");
    expect(slugLocale("/info", MAP)).toBeUndefined();
    expect(slugLocale("/about", MAP)).toBeUndefined();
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
    const options = { defaultLocale: "en", localePrefix: "as-needed" as const, pathnames: MAP };
    expect(buildLocalizedPath("/about", "uk", options)).toBe(
      "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81",
    );
    expect(buildLocalizedPath("/about", "en", options)).toBe("/about");
  });
});
