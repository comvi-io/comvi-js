/**
 * Routing contract 2.1 in `@comvi/next`: an unknown key is an error at the top
 * level and inside `localeDetection` / `localeCookie`, an allowed key whose
 * release has not come yet throws `later`, and `alternateLinks` points to `use`.
 * `createMiddleware` checks in every build; `defineRouting` in the dev build.
 */
import { describe, expect, it } from "vitest";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";

const BASE = { locales: ["en", "de"], defaultLocale: "en" } as const;
const middleware = (extra: Record<string, unknown>) => () =>
  createMiddleware({ ...BASE, ...extra } as never);
const routing = (extra: Record<string, unknown>) => () =>
  defineRouting({ ...BASE, ...extra } as never);

describe("createMiddleware rejects what the contract does not have", () => {
  it("a misspelt key inside localeDetection", () => {
    expect(middleware({ localeDetection: { redirecton: "all" } })).toThrow(
      "[@comvi/next] `localeDetection.redirecton` is not an option.",
    );
  });

  it("a key inside localeCookie, with the key that replaced it", () => {
    expect(middleware({ localeCookie: { cookieName: "x" } })).toThrow(
      "[@comvi/next] `localeCookie.cookieName` is not an option: use `localeCookie.name`.",
    );
  });

  it("an unknown top-level key", () => {
    expect(middleware({ pathname: {} })).toThrow("[@comvi/next] `pathname` is not an option.");
  });

  it("alternateLinks as a boolean, pointing to use", () => {
    expect(middleware({ alternateLinks: true })).toThrow(
      "[@comvi/next] `alternateLinks` is not an option: use `use: [alternateLinks]`.",
    );
  });

  // (the shared check lists the modes the core does not keep `later` for this adapter: core
  // request 1 of lot D1-Next adds "prefix_and_default", which the adapter takes since D1 A)
  it("a localePrefix outside the modes", () => {
    expect(middleware({ localePrefix: "sometimes" })).toThrow(
      '[@comvi/next] `localePrefix` must be one of "always", "as-needed", "never".',
    );
  });

  it("trustForwardedHost is a boolean; use an array of the built-in plugins (lot D1)", () => {
    expect(middleware({ trustForwardedHost: true })).not.toThrow();
    expect(middleware({ trustForwardedHost: 1 })).toThrow(
      "[@comvi/next] `trustForwardedHost` must be one of true, false.",
    );
    expect(middleware({ use: [] })).not.toThrow();
    expect(middleware({ use: true })).toThrow(expect.objectContaining({ code: "invalid_value" }));
  });
});

describe("defineRouting (dev build) rejects keys of the server and unknown keys", () => {
  it("localeDetection belongs to createMiddleware", () => {
    expect(routing({ localeDetection: false })).toThrow(
      "[@comvi/next] `localeDetection` is not an option.",
    );
  });

  it("domains is checked by its own rule (5.4)", () => {
    expect(routing({ domains: true })).toThrow("[@comvi/next] `domains` must be an object with");
    expect(middleware({ domains: true })).toThrow("[@comvi/next] `domains` must be an object with");
    expect(
      routing({ domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }] }),
    ).toThrow(expect.objectContaining({ code: "use_missing" }));
  });

  it("localePrefixes is checked by its own rule in both (5.6)", () => {
    expect(routing({ localePrefixes: true })).toThrow(
      "[@comvi/next] `localePrefixes` must be an object of locales.",
    );
    expect(middleware({ localePrefixes: true })).toThrow(
      "[@comvi/next] `localePrefixes` must be an object of locales.",
    );
    expect(middleware({ localePrefixes: { de: "/d" } })).not.toThrow();
  });

  it("the routing it returns is accepted by createMiddleware as it is", () => {
    expect(() =>
      createMiddleware({ ...defineRouting(BASE), localeDetection: false }),
    ).not.toThrow();
  });
});

describe("defaultLocale must be one of locales (review item 10)", () => {
  it("createMiddleware (development build) throws, naming it", () => {
    expect(() => createMiddleware({ locales: ["de"], defaultLocale: "en" } as never)).toThrow(
      '[@comvi/next] `defaultLocale` ("en") must be one of `locales`.',
    );
  });

  it("defineRouting throws too", () => {
    expect(() => defineRouting({ locales: ["de"], defaultLocale: "en" } as never)).toThrow(
      "must be one of `locales`",
    );
  });
});

describe("defineRouting returns one normalized, immutable snapshot (review item 11)", () => {
  it("dedupes locales before checking and returns the deduped list", () => {
    const routing = defineRouting({
      locales: ["en", "de", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/ueber-uns" } },
    });
    expect(routing.locales).toEqual(["en", "de"]);
  });

  it("is frozen in the development build, its map included", () => {
    const routing = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/ueber-uns" } },
    });
    expect(Object.isFrozen(routing)).toBe(true);
    expect(Object.isFrozen(routing.pathnames)).toBe(true);
    expect(Object.isFrozen(routing.pathnames["/about"])).toBe(true);
    expect(Object.isFrozen(routing.locales)).toBe(true);
  });

  it.each(["localeCookie", "localeDetection"])("%s: true from JavaScript is rejected", (key) => {
    const config = { ...BASE, [key]: true } as never;
    const create =
      key === "localeCookie" ? () => defineRouting(config) : () => createMiddleware(config);
    expect(create).toThrow(`\`${key}\` must be one of`);
  });
});
