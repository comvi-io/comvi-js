/**
 * Routing contract 2.1, the allowed keys (§6 gate) of the Nuxt module: every routing key
 * either changes a row of the shared matrix or throws `later` in this release; an
 * exception is data with its reason. The test walks
 * the exported list, not names written here.
 */
import { describe, expect, it, vi } from "vitest";
import {
  ALLOWED_KEY_EXCEPTIONS,
  keysThatChangeARow,
} from "@comvi/test-utils/routingPolicyContract";
import { LATER_KEYS, NUXT_ROUTING_KEYS } from "../src/runtime/_vendor/locale-routing";

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (path: string) => `/resolved/${path}` }),
  findPath: vi.fn(async () => undefined),
  addPlugin: vi.fn(),
  addTemplate: vi.fn(),
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: vi.fn(),
  updateTemplates: vi.fn(),
}));

const setup = async (options: Record<string, unknown>) => {
  const definition = (await import("../src/module")).default as unknown as {
    setup(options: unknown, nuxt: unknown): Promise<void>;
  };
  return definition.setup(
    { locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC", ...options },
    {
      hook: vi.fn(),
      options: {
        runtimeConfig: { public: {} },
        srcDir: "/absent-src",
        rootDir: "/absent-root",
        build: { transpile: [] },
        vite: { optimizeDeps: { include: [] } },
      },
    },
  );
};

/**
 * Keys a later 0.8 release implements in Nuxt: the shared ones (`pathnames` landed in lot B),
 * but those lot D1-Nuxt implements while the core still lists them (core request R1).
 */
const NUXT_IMPLEMENTED = ["localePrefixes", "domains", "trustForwardedHost", "alternateLinks"];
const NUXT_LATER = LATER_KEYS.filter((k) => !NUXT_IMPLEMENTED.includes(k));
const changing = keysThatChangeARow();

/** The expected schema, written here independently of the exported list (review item 19). */
const EXPECTED = {
  routing: [
    "locales",
    "defaultLocale",
    "localePrefix",
    "localeCookie",
    "pathnames",
    "domains",
    "localePrefixes",
    "trailingSlash",
    "localeDetection",
    "redirectStatusCode",
    "trustForwardedHost",
    "alternateLinks",
  ],
  localeCookie: ["name", "maxAge", "secure", "sameSite", "domain"],
  localeDetection: ["order", "redirectOn", "queryParam", "headerName", "resolveAcceptLanguage"],
};

it("the exported list is the expected schema", () => {
  expect([...NUXT_ROUTING_KEYS].sort()).toEqual([...EXPECTED.routing].sort());
});

describe("comvi routing keys", () => {
  it.each(EXPECTED.routing)(
    "%s changes a matrix answer, throws later, or is a recorded exception",
    async (key) => {
      if (NUXT_LATER.includes(key)) {
        await expect(setup({ [key]: true })).rejects.toThrow("is not available yet");
        return;
      }
      expect(
        changing.has(key) || key in ALLOWED_KEY_EXCEPTIONS,
        `${key}: no pair of matrix rows that differ in it answers differently, and it is not in ALLOWED_KEY_EXCEPTIONS`,
      ).toBe(true);
    },
  );

  it("redirectOn, nested in localeDetection, changes matrix rows; another value throws", async () => {
    expect(changing.has("localeDetection.redirectOn")).toBe(true);
    await expect(setup({ localeDetection: { redirectOn: "some" } })).rejects.toThrow(
      '[@comvi/nuxt] `comvi.localeDetection.redirectOn` must be one of "root", "all".',
    );
  });
});

describe.each(["localeCookie", "localeDetection"] as const)("%s, nested", (group) => {
  const sample: Record<string, unknown> = {
    resolveAcceptLanguage: () => undefined,
    order: [],
    redirectOn: "all",
    sameSite: "lax",
    secure: true,
    maxAge: 1,
  };
  it.each(EXPECTED[group])(
    `${group}.%s is accepted and changes a matrix answer (or is an exception)`,
    async (key) => {
      await expect(setup({ [group]: { [key]: sample[key] ?? "x" } })).resolves.toBeUndefined();
      const path = `${group}.${key}`;
      expect(
        changing.has(path) || path in ALLOWED_KEY_EXCEPTIONS,
        `${path}: no pair of matrix rows that differ in it answers differently`,
      ).toBe(true);
    },
  );

  it("an unknown nested key throws", async () => {
    await expect(setup({ [group]: { nope: 1 } })).rejects.toThrow(
      `\`comvi.${group}.nope\` is not an option`,
    );
  });
});
