// @vitest-environment node
// (node: `Host` is a forbidden header in a browser-like environment)
/**
 * Routing contract 2.1, the allowed keys (§6 gate, review item 19). The expected schema is
 * written HERE, independently of the exported lists, so a key dropped from a list fails.
 * Every allowed key either CHANGES an answer of the shared matrix (two rows that differ in
 * it answer differently), throws `later` in this release, or is an exception recorded as
 * data with its reason (`ALLOWED_KEY_EXCEPTIONS`). The nested keys of `localeCookie` and
 * `localeDetection` are walked too, through the public entry point.
 */
import { describe, expect, it } from "vitest";
import { DEFINE_ROUTING_KEYS, LATER_KEYS, MIDDLEWARE_KEYS } from "@comvi/locale-routing";
import {
  ALLOWED_KEY_EXCEPTIONS,
  keysThatChangeARow,
} from "@comvi/test-utils/routingPolicyContract";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";
import { ROUTING_KEYS } from "../src/routing/options";
import { domains } from "../src/routing/domains";

const EXPECTED = {
  defineRouting: [
    "locales",
    "defaultLocale",
    "localePrefix",
    "localeCookie",
    "pathnames",
    "domains",
    "localePrefixes",
    "trailingSlash",
    "use",
  ],
  createMiddleware: [
    "locales",
    "defaultLocale",
    "localePrefix",
    "localeCookie",
    "pathnames",
    "domains",
    "localePrefixes",
    "trailingSlash",
    "detectLocale",
    "localeDetection",
    "redirectStatusCode",
    "trustForwardedHost",
    "use",
  ],
  localeCookie: ["name", "maxAge", "secure", "sameSite", "domain"],
  localeDetection: ["order", "redirectOn", "queryParam", "headerName", "resolveAcceptLanguage"],
};

const BASE = { locales: ["en", "de"], defaultLocale: "en" };
const changing = keysThatChangeARow();

/**
 * Lot D1: a key this adapter implements while the shared matrix's rows that differ in it are
 * still pending here, shown to change an answer of THIS middleware: one request, two settings.
 */
const ADAPTER_PAIRS: Record<string, { a: object; b: object; path: string }> = {
  localePrefixes: { a: {}, b: { localePrefixes: { de: "/d" } }, path: "/d/x" },
  // (the plugin with its data: `domains` without it is `use_missing`)
  use: {
    a: {},
    b: {
      domains: [{ domain: "example.com", defaultLocale: "de", locales: ["de", "en"] }],
      use: [domains],
    },
    path: "/x",
  },
};
function answer(settings: object, path: string) {
  const response = createMiddleware({ ...BASE, ...settings } as never)(
    new NextRequest(`https://example.com${path}`, { headers: { host: "example.com" } }),
  );
  return [
    response.status,
    response.headers.get("location"),
    response.headers.get("x-comvi-locale"),
  ];
}

it("the exported lists are the expected schema", () => {
  // (`use` is this adapter's addition to the shared list until core request 2 of lot D1-Next)
  expect([...ROUTING_KEYS].sort()).toEqual([...EXPECTED.defineRouting].sort());
  expect([...DEFINE_ROUTING_KEYS, "use"].sort()).toEqual([...EXPECTED.defineRouting].sort());
  expect([...MIDDLEWARE_KEYS].sort()).toEqual([...EXPECTED.createMiddleware].sort());
});

describe.each([
  [
    "createMiddleware",
    EXPECTED.createMiddleware,
    (extra: object) => createMiddleware({ ...BASE, ...extra } as never),
  ],
  [
    "defineRouting",
    EXPECTED.defineRouting,
    (extra: object) => defineRouting({ ...BASE, ...extra } as never),
  ],
] as const)("%s", (_name, keys, create) => {
  it.each([...keys])(
    "%s changes a matrix answer, throws later, or is a recorded exception",
    (key) => {
      if (LATER_KEYS.includes(key)) {
        expect(() => create({ [key]: key === "use" ? [] : true })).toThrow("is not available yet");
        return;
      }
      const pair = ADAPTER_PAIRS[key];
      if (pair) {
        expect(answer(pair.a, pair.path)).not.toEqual(answer(pair.b, pair.path));
        return;
      }
      expect(
        changing.has(key) || key in ALLOWED_KEY_EXCEPTIONS,
        `${key}: no pair of matrix rows that differ in it answers differently, and it is not in ALLOWED_KEY_EXCEPTIONS`,
      ).toBe(true);
    },
  );
});

describe.each(["localeCookie", "localeDetection"] as const)("%s, nested", (group) => {
  it.each(EXPECTED[group])(
    `${group}.%s is accepted and changes a matrix answer (or is an exception)`,
    (key) => {
      const value =
        key === "resolveAcceptLanguage"
          ? () => undefined
          : key === "order"
            ? []
            : key === "redirectOn"
              ? "all"
              : key === "sameSite"
                ? "lax"
                : key === "secure"
                  ? true
                  : key === "maxAge"
                    ? 1
                    : "x";
      expect(() => createMiddleware({ ...BASE, [group]: { [key]: value } } as never)).not.toThrow();
      const path = `${group}.${key}`;
      expect(
        changing.has(path) || path in ALLOWED_KEY_EXCEPTIONS,
        `${path}: no pair of matrix rows that differ in it answers differently`,
      ).toBe(true);
    },
  );

  it("an unknown nested key throws", () => {
    expect(() => createMiddleware({ ...BASE, [group]: { nope: 1 } } as never)).toThrow(
      `\`${group}.nope\` is not an option`,
    );
  });
});

describe("the D1 options go straight to the core's check (core request 1 of lot D1-Next)", () => {
  it.each([
    [
      "invalid_value",
      { localePrefix: "x" },
      '`localePrefix` must be one of "always", "as-needed", "never", "prefix_and_default".',
    ],
    [
      "invalid_value",
      { trustForwardedHost: "yes" },
      "`trustForwardedHost` must be one of true, false.",
    ],
    ["domain_entry", { domains: { domain: "a.test" } }, "`domains` must be an object"],
    ["page_not_object", { localePrefixes: ["/x"] }, "`localePrefixes` "],
    ["invalid_value", { use: {} }, "`use` must be one of"],
  ])("createMiddleware: %s %j", (code, options, text) => {
    expect(() => createMiddleware({ ...BASE, ...options } as never)).toThrow(
      expect.objectContaining({ code, message: expect.stringContaining("[@comvi/next] " + text) }),
    );
  });

  it("defineRouting takes prefix_and_default and localePrefixes, and rejects a mode outside the four", () => {
    expect(() =>
      defineRouting({
        ...BASE,
        localePrefix: "prefix_and_default",
        localePrefixes: { de: "/d" },
      } as never),
    ).not.toThrow();
    expect(() => defineRouting({ ...BASE, localePrefix: "x" } as never)).toThrow(
      expect.objectContaining({ code: "invalid_value" }),
    );
  });
});
