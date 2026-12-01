/**
 * What the two adapter lots of D1 asked of the core (D1-Next requests 1–7, D1-Nuxt R1–R2), on
 * the core's own exports: each adapter then calls the core's check directly, with no stand-in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADAPTER_LATER_KEYS,
  ADAPTER_LATER_VALUES,
  checkRoutingOptions,
  checkStaticBuild,
  DEFINE_ROUTING_KEYS,
  LATER_KEYS,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  ROUTING_ERRORS,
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

describe("(c) Next 3: one code for domains in a static build, both adapters", () => {
  const DOMAINS = [{ domain: "a.test", defaultLocale: "en", locales: ["en"] }];
  it("domain_static, the framework's command passed in", () => {
    expect(ROUTING_ERRORS).toHaveProperty("domain_static");
    expect(() =>
      checkStaticBuild(DOMAINS, "@comvi/next", "", 'next.config `output: "export"`'),
    ).toThrow(
      expect.objectContaining({
        code: "domain_static",
        message:
          '[@comvi/next] `domains` cannot be used with a static build, which has no server to read the request\'s host (next.config `output: "export"`): build for a server, or remove the domains.',
      }),
    );
    expect(() => checkStaticBuild(DOMAINS, "@comvi/nuxt", "comvi.", "`nuxt generate`")).toThrow(
      "[@comvi/nuxt] `comvi.domains` cannot be used with a static build, which has no server to read the request's host (`nuxt generate`): build for a server, or remove the domains.",
    );
  });
  it("no domains, or an empty list: nothing to say", () => {
    for (const domains of [undefined, []])
      expect(() =>
        checkStaticBuild(domains, "@comvi/nuxt", "comvi.", "`nuxt generate`"),
      ).not.toThrow();
  });
});

describe("(d) Next 4: checkUse checks the plugins' configuration in a production build too", () => {
  // Next's production build (what `next build` runs) defines `__DEV__` false: the build-phase
  // check is checkUse, which the adapters call there; nothing of it is folded by `__DEV__`.
  const dev = (globalThis as { __DEV__?: boolean }).__DEV__;
  beforeEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    vi.resetModules();
  });
  afterEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = dev;
  });

  it("a bad domains entry and a missing Link origin are errors (their codes)", async () => {
    const core = await import("../src/index");
    const routing = {
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    } as const;
    expect(() =>
      core.checkUse(
        { ...routing, domains: [{ domain: "a.test" }] as never },
        [core.domains],
        "@comvi/next",
        "routing",
      ),
    ).toThrow(
      expect.objectContaining({
        code: "domain_entry",
        message: expect.stringContaining("(domain_entry)."),
      }),
    );
    expect(() => core.checkUse(routing, [core.alternateLinks()], "@comvi/next")).toThrow(
      "[@comvi/next] `alternateLinks({ origin })` (link_origin).",
    );
  });
});

describe("(h) Nuxt R2: the Link origin check names the adapter's place", () => {
  it("Next's by default, the adapter's when passed", async () => {
    const { checkLinkOrigin } = await import("../src/index");
    expect(() => checkLinkOrigin(undefined, {}, "@comvi/next")).toThrow(
      "[@comvi/next] `alternateLinks({ origin })` must be the app's origin",
    );
    expect(() =>
      checkLinkOrigin("ftp://a.test", {}, "@comvi/nuxt", "`comvi.alternateLinks.origin`"),
    ).toThrow(
      expect.objectContaining({
        code: "link_origin",
        message: expect.stringContaining(
          '[@comvi/nuxt] `comvi.alternateLinks.origin` ("ftp://a.test") must be the app\'s origin',
        ),
      }),
    );
  });
});

describe("(g) Next 7: the domains plugin's scope names the request's configured origin", () => {
  it('a configured host: its origin (the request\'s protocol); another host: ""', async () => {
    const { domains } = await import("../src/index");
    const hooks = domains.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "as-needed",
        domains: [
          { domain: "a.test", defaultLocale: "en", locales: ["en"] },
          { domain: "b.test:8080", defaultLocale: "de", locales: ["de"] },
        ],
        trustForwardedHost: true,
      },
      undefined,
    );
    const at = (host: string, forwarded?: string) =>
      hooks.scope!({
        header: (n) => (n === "host" ? host : n === "x-forwarded-host" ? forwarded : undefined),
        protocol: "https:",
      }).origin;
    expect(at("A.test")).toBe("https://a.test");
    expect(at("a.test", "b.test:8080")).toBe("https://b.test:8080");
    expect(at("evil.test")).toBe("");
  });
});
