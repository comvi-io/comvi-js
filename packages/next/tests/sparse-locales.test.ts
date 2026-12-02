// @vitest-environment node
/** A sparse locale list (`["en", , "fr"]`) is the coded `invalid_type` at configuration. */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";

// eslint-disable-next-line no-sparse-arrays
const SPARSE = ["en", , "fr"] as string[];

describe("a sparse locale list", () => {
  it("defineRouting throws invalid_type", () => {
    expect(() => defineRouting({ locales: SPARSE, defaultLocale: "en" })).toThrow(
      expect.objectContaining({ code: "invalid_type" }),
    );
  });
});
