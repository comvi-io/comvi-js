/**
 * Malformed options as an app may write them (no type checker on a `.js` config) get the coded
 * routing error from every entry, never a native `TypeError`.
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { defineRouting as defineServerRouting } from "../src/routing/defineRouting.server";
import { createMiddleware } from "../src/middleware/createMiddleware";

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code ?? `uncoded ${(error as Error).name}`;
  }
  return "no error";
};

describe("malformed raw options: the coded routing error", () => {
  it.each([
    ["locales 42", { locales: 42, defaultLocale: "en" }],
    ["no options", null],
  ])("%s: invalid_type from defineRouting (client and server) and createMiddleware", (_, raw) => {
    for (const entry of [defineRouting, defineServerRouting, createMiddleware])
      expect(codeOf(() => (entry as (c: unknown) => unknown)(raw))).toBe("invalid_type");
  });
});
