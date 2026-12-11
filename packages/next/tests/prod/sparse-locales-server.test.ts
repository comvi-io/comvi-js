// @vitest-environment node
/**
 * Production (`__DEV__` false), the server entry (`react-server`), outside `next build`: a sparse
 * locale list (`["en", , "fr"]`) is the coded `invalid_type` at configuration, as in the client
 * entry.
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../../src/routing/defineRouting.server";

// eslint-disable-next-line no-sparse-arrays
const SPARSE = ["en", , "fr"] as string[];

describe("a sparse locale list, server entry", () => {
  it("defineRouting throws invalid_type at production runtime", () => {
    expect(process.env.NEXT_PHASE).toBeUndefined();
    expect(() => defineRouting({ locales: SPARSE, defaultLocale: "en" })).toThrow(
      expect.objectContaining({ code: "invalid_type" }),
    );
  });
});
