/**
 * Routing contract 5.9, `redirectStatusCode` (lot D2 B): the ONE rule both adapters call.
 * The configured status applies only when the locale came from the PATH (its prefix, or the
 * default an unprefixed path implies) and the response writes no cookie; every other
 * redirect is 307. A cached permanent redirect that chose a language by cookie or header, or
 * skipped the cookie of a named switch, would stick to that language and break the switcher.
 */
import { describe, expect, it } from "vitest";
import {
  checkRoutingOptions,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  redirectStatus,
  REDIRECT_STATUSES,
  type LocaleVia,
} from "../src/index";

const VIAS: LocaleVia[] = ["path", "custom", "detected", "implied", "default"];

describe("redirectStatus", () => {
  it("unset: 307 everywhere", () => {
    for (const via of VIAS)
      for (const writes of [true, false]) expect(redirectStatus(via, writes, undefined)).toBe(307);
  });

  it.each(REDIRECT_STATUSES)(
    "%s applies to a locale from the path that writes no cookie",
    (code) => {
      expect(redirectStatus("path", false, code)).toBe(code);
      expect(redirectStatus("implied", false, code)).toBe(code);
    },
  );

  it("anything else is 307: a written cookie, or a locale from a cookie, header, query, detector or nothing", () => {
    expect(redirectStatus("path", true, 308)).toBe(307);
    expect(redirectStatus("implied", true, 301)).toBe(307);
    for (const via of ["custom", "detected", "default"] as const)
      for (const writes of [true, false]) expect(redirectStatus(via, writes, 308)).toBe(307);
  });
});

describe("the option", () => {
  it("the five statuses are accepted by createMiddleware", () => {
    expect([...REDIRECT_STATUSES]).toEqual([301, 302, 303, 307, 308]);
    for (const code of REDIRECT_STATUSES)
      expect(() =>
        checkRoutingOptions({ redirectStatusCode: code }, MIDDLEWARE_KEYS, "@comvi/next"),
      ).not.toThrow();
  });

  it.each([200, 304, 404, "308", true, 0])("%s is a configuration error with a code", (value) => {
    expect(() =>
      checkRoutingOptions({ redirectStatusCode: value }, MIDDLEWARE_KEYS, "@comvi/next"),
    ).toThrow(
      expect.objectContaining({
        code: "invalid_value",
        message: "[@comvi/next] `redirectStatusCode` must be one of 301, 302, 303, 307, 308.",
      }),
    );
  });

  it("the Nuxt module has it too, with the same check under its prefix", () => {
    for (const code of REDIRECT_STATUSES)
      expect(() =>
        checkRoutingOptions(
          { redirectStatusCode: code },
          NUXT_ROUTING_KEYS,
          "@comvi/nuxt",
          "comvi.",
        ),
      ).not.toThrow();
    expect(() =>
      checkRoutingOptions({ redirectStatusCode: 300 }, NUXT_ROUTING_KEYS, "@comvi/nuxt", "comvi."),
    ).toThrow(
      expect.objectContaining({
        code: "invalid_value",
        message: "[@comvi/nuxt] `comvi.redirectStatusCode` must be one of 301, 302, 303, 307, 308.",
      }),
    );
  });
});

describe("N1: production fails safe (no development check runs there)", () => {
  it.each([200, 304, "308", 0, true])("a configured %j outside the five is 307", (value) => {
    expect(redirectStatus("path", false, value as never)).toBe(307);
    expect(redirectStatus("implied", false, value as never)).toBe(307);
  });
});
