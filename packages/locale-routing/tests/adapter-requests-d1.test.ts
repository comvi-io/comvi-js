/**
 * What the two adapter lots of D1 asked of the core (D1-Next requests 1–7, D1-Nuxt R1–R2), on
 * the core's own exports: each adapter then calls the core's check directly, with no stand-in.
 */
import { describe, expect, it } from "vitest";
import {
  ADAPTER_LATER_KEYS,
  ADAPTER_LATER_VALUES,
  checkRoutingOptions,
  DEFINE_ROUTING_KEYS,
  LATER_KEYS,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
} from "../src/index";

const BASE = { locales: ["en", "de"], defaultLocale: "en" };
const ADAPTERS = [
  ["@comvi/next", MIDDLEWARE_KEYS, ""],
  ["@comvi/nuxt", NUXT_ROUTING_KEYS, "comvi."],
] as const;

describe("(a) Next 1, Nuxt R1: the shared check takes the D1 options of both adapters", () => {
  it("no D1 key is `later` for either adapter", () => {
    for (const [pkg] of ADAPTERS)
      for (const key of [
        "domains",
        "localePrefixes",
        "trustForwardedHost",
        "use",
        "alternateLinks",
      ]) {
        expect(LATER_KEYS).not.toContain(key);
        expect(ADAPTER_LATER_KEYS[pkg] || []).not.toContain(key);
      }
  });

  it("prefix_and_default is a mode of both adapters", () => {
    for (const [pkg, keys] of ADAPTERS) {
      expect(ADAPTER_LATER_VALUES[pkg]).toBeUndefined();
      expect(() =>
        checkRoutingOptions({ ...BASE, localePrefix: "prefix_and_default" }, keys, pkg),
      ).not.toThrow();
    }
  });

  it("an invalid mode lists the four in both adapters", () => {
    for (const [pkg, keys, place] of ADAPTERS)
      expect(() => checkRoutingOptions({ ...BASE, localePrefix: "x" }, keys, pkg, place)).toThrow(
        expect.objectContaining({
          code: "invalid_value",
          message: expect.stringContaining(
            "`" +
              place +
              'localePrefix` must be one of "always", "as-needed", "never", "prefix_and_default".',
          ),
        }),
      );
  });

  it("each D1 key's valid value passes the shared check (the adapter checks no stand-in)", () => {
    for (const [pkg, keys] of ADAPTERS) {
      const config = {
        ...BASE,
        localePrefixes: { de: "/germany" },
        domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
        trustForwardedHost: true,
      };
      expect(() => checkRoutingOptions(config, keys, pkg)).not.toThrow();
    }
    expect(() =>
      checkRoutingOptions(
        { ...BASE, alternateLinks: { origin: "https://a.test" } },
        NUXT_ROUTING_KEYS,
        "@comvi/nuxt",
      ),
    ).not.toThrow();
    expect(() =>
      checkRoutingOptions({ ...BASE, use: [] }, MIDDLEWARE_KEYS, "@comvi/next"),
    ).not.toThrow();
  });

  it("trustForwardedHost other than a boolean is invalid_value (one rule for both adapters)", () => {
    for (const [pkg, keys, place] of ADAPTERS)
      expect(() =>
        checkRoutingOptions({ ...BASE, trustForwardedHost: "yes" }, keys, pkg, place),
      ).toThrow(
        expect.objectContaining({
          code: "invalid_value",
          message: expect.stringContaining(
            "`" + place + "trustForwardedHost` must be one of true, false.",
          ),
        }),
      );
  });

  it("domains other than an array is domain_entry (one rule for both adapters)", () => {
    for (const [pkg, keys, place] of ADAPTERS)
      expect(() =>
        checkRoutingOptions({ ...BASE, domains: { domain: "a.test" } }, keys, pkg, place),
      ).toThrow(
        expect.objectContaining({
          code: "domain_entry",
          message: expect.stringContaining("`" + place + "domains` must be an object"),
        }),
      );
  });
});

describe("(b) Next 2: `use` is a key of the routing object", () => {
  it("DEFINE_ROUTING_KEYS has it; the routing's check takes it", () => {
    expect(DEFINE_ROUTING_KEYS).toContain("use");
    expect(() =>
      checkRoutingOptions({ ...BASE, use: [] }, DEFINE_ROUTING_KEYS, "@comvi/next"),
    ).not.toThrow();
  });
});
