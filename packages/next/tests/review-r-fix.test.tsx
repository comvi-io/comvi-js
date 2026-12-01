/**
 * The final review's fix round on `@comvi/next` (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";
import { switchLocalePath } from "../src/routing/utils";
import type { RoutingConfig } from "../src/routing/types";

describe("B1 (R2b S1): the switcher keeps the locale-code rule", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: { "/[section]/help": {} },
  } as RoutingConfig);

  it('useSwitchLocalePath gives "" for the default locale where /en/de/help would land in German', () => {
    expect(switchLocalePath(routing, "/de/de/help", "de", "en")).toBe("");
    expect(switchLocalePath(routing, "/de/de/help", "de", "de")).toBe("/de/de/help");
  });
});

describe("B2 (R2b S3): the option shapes that misrouted or threw per request are configuration errors", () => {
  const codeOf = (run: () => unknown) => {
    try {
      run();
      return "accepted";
    } catch (error) {
      return (error as { code?: string }).code ?? `untyped: ${String(error)}`;
    }
  };
  it.each([
    ["createMiddleware({})", {}],
    ['locales: "en"', { locales: "en", defaultLocale: "en" }],
    ["locales with a number", { locales: ["en", 5], defaultLocale: "en" }],
    ["locales of objects", { locales: [{ code: "en" }], defaultLocale: "en" }],
    [
      "a cookie name with attributes",
      { locales: ["en"], defaultLocale: "en", localeCookie: "a=b; Domain=evil.com" },
    ],
  ])("%s: invalid_value in createMiddleware and defineRouting", (_, input) => {
    expect(codeOf(() => createMiddleware(input as never))).toBe("invalid_value");
    expect(codeOf(() => defineRouting(input as never))).toBe("invalid_value");
  });
  it("localeDetection: 7 in createMiddleware (a middleware key)", () => {
    const input = { locales: ["en"], defaultLocale: "en", localeDetection: 7 };
    expect(codeOf(() => createMiddleware(input as never))).toBe("invalid_value");
  });
});
