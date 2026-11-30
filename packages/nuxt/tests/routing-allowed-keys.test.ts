/**
 * Routing contract 2.1, the allowed keys (§6 gate) of the Nuxt module: every routing key
 * either changes a row of the shared matrix or throws `later` in this release (in Nuxt,
 * `pathnames` too, until lot B); an exception is data with its reason. The test walks
 * the exported list, not names written here.
 */
import { describe, expect, it, vi } from "vitest";
import { ALLOWED_KEY_EXCEPTIONS, keysTheMatrixSets } from "@comvi/test-utils/routingPolicyContract";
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

/** Keys a later 0.8 release implements in Nuxt: the shared ones and `pathnames` (lot B). */
const NUXT_LATER = [...LATER_KEYS, "pathnames"];
const covered = keysTheMatrixSets();

describe("comvi routing keys", () => {
  it.each([...NUXT_ROUTING_KEYS])(
    "%s changes a matrix row, throws later, or is a recorded exception",
    async (key) => {
      if (NUXT_LATER.includes(key)) {
        const value = key === "pathnames" ? { "/about": { de: "/ueber-uns" } } : true;
        await expect(setup({ [key]: value })).rejects.toThrow("is not available yet");
        return;
      }
      expect(
        covered.has(key) || key in ALLOWED_KEY_EXCEPTIONS,
        `${key}: no matrix row sets it and it is not in ALLOWED_KEY_EXCEPTIONS`,
      ).toBe(true);
    },
  );

  it("redirectOn, nested in localeDetection, changes matrix rows; another value throws", async () => {
    expect(covered.has("localeDetection.redirectOn")).toBe(true);
    await expect(setup({ localeDetection: { redirectOn: "some" } })).rejects.toThrow(
      '[@comvi/nuxt] `comvi.localeDetection.redirectOn` must be one of "root", "all".',
    );
  });
});
