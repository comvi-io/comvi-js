/**
 * Review round of lot C1-core (2026-12-01): the items that become permanent at 1.0, each
 * pinned here (S1–S4, N1–N9 of the review).
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  formatUrl,
  pageUrl,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;
const compiled = (map: PathnamesMap, emptyRest = false) => {
  validatePathnames(map, LOCALES, "@comvi/next", { emptyRest });
  return compilePathnames(map, emptyRest)!;
};

describe("S1: a named switch on a page outside i18n is inert", () => {
  const c = compiled({ "/admin": false, "/about": { de: "/ueber" } });
  const admin = { key: "/admin", captures: {} };

  it('op 1 gives "" in every locale; op 0 keeps the unprefixed key path', () => {
    for (const l of LOCALES) {
      expect(pageUrl(c, AS_NEEDED, admin, l, { op: 1 })).toBe("");
      expect(formatUrl(c, AS_NEEDED, "/admin?x=1", l, { op: 1 })).toBe("");
      expect(pageUrl(c, AS_NEEDED, admin, l)).toBe("/admin");
      expect(formatUrl(c, AS_NEEDED, "/admin?x=1", l)).toBe("/admin?x=1");
    }
  });
});
