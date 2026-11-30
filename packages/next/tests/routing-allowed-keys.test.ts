/**
 * Routing contract 2.1, the allowed keys (§6 gate): every key `defineRouting` and
 * `createMiddleware` allow either changes a row of the shared matrix or throws `later`
 * in this release; an exception is data with its reason (`ALLOWED_KEY_EXCEPTIONS`).
 * The test walks the exported lists, not names written here.
 */
import { describe, expect, it } from "vitest";
import { DEFINE_ROUTING_KEYS, LATER_KEYS, MIDDLEWARE_KEYS } from "@comvi/locale-routing";
import { ALLOWED_KEY_EXCEPTIONS, keysTheMatrixSets } from "@comvi/test-utils/routingPolicyContract";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";

const BASE = { locales: ["en", "de"], defaultLocale: "en" };
const covered = keysTheMatrixSets();

describe.each([
  [
    "createMiddleware",
    MIDDLEWARE_KEYS,
    (extra: object) => createMiddleware({ ...BASE, ...extra } as never),
  ],
  [
    "defineRouting",
    DEFINE_ROUTING_KEYS,
    (extra: object) => defineRouting({ ...BASE, ...extra } as never),
  ],
] as const)("%s", (_name, keys, create) => {
  it.each([...keys])("%s changes a matrix row, throws later, or is a recorded exception", (key) => {
    if (LATER_KEYS.includes(key)) {
      expect(() => create({ [key]: key === "use" ? [] : true })).toThrow("is not available yet");
      return;
    }
    expect(
      covered.has(key) || key in ALLOWED_KEY_EXCEPTIONS,
      `${key}: no matrix row sets it and it is not in ALLOWED_KEY_EXCEPTIONS`,
    ).toBe(true);
  });
});

it("redirectOn, nested in localeDetection, changes matrix rows; another value throws", () => {
  expect(covered.has("localeDetection.redirectOn")).toBe(true);
  expect(() =>
    createMiddleware({ ...BASE, localeDetection: { redirectOn: "some" as never } }),
  ).toThrow('[@comvi/next] `localeDetection.redirectOn` must be one of "root", "all".');
});
