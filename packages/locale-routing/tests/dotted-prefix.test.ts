/**
 * A dot inside a custom prefix (review S6; routing contract 5.7's example `/v1.2`): still one
 * segment, never `.` or `..`, the same uniqueness rules; the trailing-slash dot rule reads the
 * page's path only, never the prefix.
 */
import { describe, expect, it } from "vitest";
import {
  checkLocalePrefixes,
  finishUrl,
  localeFreeSegment,
  localeOf,
  splitLocalePrefix,
} from "../src/index";

const LOCALES = ["en", "uk", "de"];
const P = { uk: "/v1.2" };
const R = { defaultLocale: "en", localePrefix: "as-needed", localePrefixes: P } as const;

describe("a dotted custom prefix", () => {
  it("is accepted; dot segments and edge dots are not", () => {
    expect(() => checkLocalePrefixes(P, LOCALES, "@comvi/next")).not.toThrow();
    for (const bad of ["/.", "/..", "/v1.", "/.v1", "/v1..2", "/v1.2/x"])
      expect(() => checkLocalePrefixes({ uk: bad }, LOCALES, "@comvi/next"), bad).toThrow(
        expect.objectContaining({ code: "prefix_value" }),
      );
    expect(() => checkLocalePrefixes({ uk: "/V1.2", de: "/v1.2" }, LOCALES, "@comvi/next")).toThrow(
      expect.objectContaining({ code: "prefix_taken" }),
    );
  });

  it("is read and written as one segment", () => {
    expect(localeOf("V1.2", LOCALES, P)).toBe("uk");
    expect(localeOf("v1x2", LOCALES, P)).toBeUndefined();
    expect(splitLocalePrefix("/v1.2/guide", LOCALES, P)).toEqual({ locale: "uk", rest: "/guide" });
    expect(finishUrl(R, "/guide", "uk")).toBe("/v1.2/guide");
  });

  it("the trailing-slash dot rule: the prefixed ROOT of a dotted prefix is its last segment (/v1.2); inner pages keep the slash", () => {
    // Review R2b S2, probed on a real Next 16 build with `trailingSlash: true`: Next answers
    // `/v1.2/` with 308 `/v1.2` (its rule reads `x.\w+/` as a file), before the middleware.
    const slash = { ...R, trailingSlash: true };
    expect(finishUrl(slash, "/", "uk")).toBe("/v1.2");
    expect(finishUrl(slash, "/guide", "uk")).toBe("/v1.2/guide/");
    expect(finishUrl(slash, "/a.b", "uk")).toBe("/v1.2/a.b");
    expect(finishUrl({ ...R, trailingSlash: false }, "/guide/", "uk")).toBe("/v1.2/guide");
  });

  it("Nuxt's first-segment rule escapes the dot (v1x2 is a page segment, v1.2 the prefix)", () => {
    const re = new RegExp(
      "^" + localeFreeSegment(["en", "v1.2", "de"]).replace(/\\\)/g, ")") + "$",
    );
    expect(re.test("v1.2")).toBe(false);
    expect(re.test("V1.2")).toBe(false);
    expect(re.test("v1x2")).toBe(true);
  });
});
