/**
 * Lot B-Next item 1: `[param]` segments are routed, so every place that validates
 * `pathnames` passes Next's grammar (`emptyRest: false`: `[[...name]]`, not `[[name]]`)
 * and, under `localePrefix: "never"`, the locales that share the one unprefixed route
 * table. `createMiddleware` checks in the development build, `defineRouting` here (the
 * dev build in the tests); the built files are `tests/dist/validation-placement.dist.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";

const BASE = { locales: ["en", "de"], defaultLocale: "en" } as const;

/** Each way of reading a config: the message it throws, or "accepted". */
function outcomes(extra: Record<string, unknown>) {
  const read = (fn: () => unknown) => {
    try {
      fn();
      return "accepted";
    } catch (error) {
      return (error as Error & { code?: string }).code ?? (error as Error).message;
    }
  };
  return {
    defineRouting: read(() => defineRouting({ ...BASE, ...extra } as never)),
    createMiddleware: read(() => createMiddleware({ ...BASE, ...extra } as never)),
  };
}
const both = (outcome: string) => ({ defineRouting: outcome, createMiddleware: outcome });

describe("pathnames with [param] segments are validated with Next's options", () => {
  it.each([
    ["[slug]", { "/blog/[slug]": { de: "/artikel/[slug]" } }],
    ["[...path]", { "/docs/[...path]": { de: "/doku/[...path]" } }],
    ["[[...path]]", { "/shop/[[...path]]": { de: "/laden/[[...path]]" } }],
    [
      "a root [[...x]] listed with {} beside translated pages",
      { "/[[...x]]": {}, "/about": { de: "/ueber-uns" } },
    ],
    [
      "the canonical-owner example",
      { "/news/[id]": { de: "/neu/[id]" }, "/news/sale": { de: "/rabatt" } },
    ],
  ])("%s is accepted", (_name, pathnames) => {
    expect(outcomes({ pathnames })).toEqual(both("accepted"));
  });

  it("Nuxt's [[name]] is outside Next's grammar", () => {
    expect(outcomes({ pathnames: { "/p/[[tab]]": {} } })).toEqual(both("segment"));
  });

  it("a [...x] key matches one segment or more in Next: /docs and /docs/[...x] do not overlap", () => {
    expect(outcomes({ pathnames: { "/docs": {}, "/docs/[...x]": {} } })).toEqual(both("accepted"));
  });

  it.each([
    ["shape", { "/blog/[slug]": { de: "/[slug]" } }],
    ["overlap", { "/p/[id]": {}, "/p/[slug]": {} }],
    ["key_chars", { "/über/[x]": {} }],
  ])("%s is thrown in every mode", (code, pathnames) => {
    expect(outcomes({ pathnames })).toEqual(both(code));
  });

  // `never`: one unprefixed route table for every locale (B.1 `U`).
  const SHARED = { "/guide": { en: "/info" }, "/company": { de: "/info" } };
  const SHADOW = { "/blog/[s]": { de: "/artikel/[s]" }, "/blog/new": { de: "/artikel/neu" } };

  it.each([
    ["unprefixed_overlap", SHARED],
    ["unprefixed_shadow", SHADOW],
  ])("never: %s is thrown, and the same map is accepted under as-needed", (code, pathnames) => {
    expect(outcomes({ localePrefix: "never", pathnames })).toEqual(both(code));
    expect(outcomes({ localePrefix: "as-needed", pathnames })).toEqual(both("accepted"));
  });
});
