// @vitest-environment node
/**
 * Fix round 3: the middleware never sees `/api…` and `/_next…` (`shouldSkipPath`), so a custom
 * prefix `api` or a `pathnames` path starting there would give URLs the routing never answers.
 * Both are a configuration error, `reserved_segment`, in development and during `next build`.
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { createMiddleware } from "../src/middleware/createMiddleware";

const BASE = { locales: ["en", "de"], defaultLocale: "en" };

describe("reserved first segments", () => {
  it.each([
    ["a custom prefix /api", { localePrefixes: { de: "/api" } }],
    ["a custom prefix /API", { localePrefixes: { de: "/API" } }],
    ["a pathnames key under /api", { pathnames: { "/api/x": {} } }],
    ["a pathnames value under /api", { pathnames: { "/x": { de: "/api/x" } } }],
    ["a pathnames value under /_next", { pathnames: { "/x": { de: "/_next/x" } } }],
  ])("%s is reserved_segment in defineRouting and createMiddleware", (_why, extra) => {
    expect(() => defineRouting({ ...BASE, ...extra } as never)).toThrow(
      expect.objectContaining({ code: "reserved_segment" }),
    );
    expect(() => createMiddleware({ ...BASE, ...extra } as never)).toThrow(
      expect.objectContaining({ code: "reserved_segment" }),
    );
  });

  it("a segment that only starts with the letters is fine", () => {
    expect(() =>
      defineRouting({
        ...BASE,
        localePrefixes: { de: "/apis" },
        pathnames: { "/x": { de: "/apix" } },
      }),
    ).not.toThrow();
  });
});
