/**
 * A sparse locale list (`["en", , "fr"]`) has a hole `.every()` skips: the hole is no locale
 * code, so the list is refused at configuration with the coded `invalid_type`.
 */
import { describe, expect, it } from "vitest";
import { checkRequiredRouting, checkRoutingOptions, MIDDLEWARE_KEYS } from "../src/index";

// eslint-disable-next-line no-sparse-arrays
const SPARSE = ["en", , "fr"];

describe("a sparse locale list is invalid_type", () => {
  it("checkRequiredRouting", () => {
    expect(() =>
      checkRequiredRouting({ locales: SPARSE, defaultLocale: "en" }, "@comvi/next"),
    ).toThrow(expect.objectContaining({ code: "invalid_type" }));
  });

  it("checkRoutingOptions", () => {
    expect(() =>
      checkRoutingOptions({ locales: SPARSE, defaultLocale: "en" }, MIDDLEWARE_KEYS, "@comvi/next"),
    ).toThrow(expect.objectContaining({ code: "invalid_type" }));
  });
});
