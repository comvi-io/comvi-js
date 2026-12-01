/**
 * The final review's fix round on the routing core (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  hasUrl,
  pageUrl,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const compiled = (map: PathnamesMap, locales: string[]) => {
  validatePathnames(map, locales, "@comvi/next", { emptyRest: false });
  return compilePathnames(map, false)!;
};

describe("B1 (R2b S1): a named switch (op 1) keeps the locale-code rule where the public URL has no prefix", () => {
  const c = compiled({ "/[section]/help": {} }, ["en", "de"]);
  const ref = { key: "/[section]/help", captures: { section: "de" } };
  const asNeeded = {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed" as const,
  };

  it("as-needed, default locale: /en/de/help would land on /de/help in German: no URL", () => {
    for (const op of [0, 1, 2] as const) {
      expect(pageUrl(c, asNeeded, ref, "en", { op })).toBe("");
      expect(hasUrl(c, asNeeded, ref, "en", op)).toBe(false);
    }
  });

  it("a locale whose public URL keeps its prefix still has the switch URL", () => {
    expect(pageUrl(c, asNeeded, ref, "de", { op: 1 })).toBe("/de/de/help");
    const always = { ...asNeeded, localePrefix: "always" as const };
    expect(pageUrl(c, always, ref, "en", { op: 1 })).toBe("/en/de/help");
  });
});
