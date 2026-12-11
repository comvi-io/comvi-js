// @vitest-environment node
/**
 * `withComvi()`, the next.config plugin. Lot 6a removed its 0.7 `config` alias (the config
 * module is the app's own server module now). It returns the function form of the config it
 * wraps, which Next calls with the phase.
 */
import { describe, it, expect } from "vitest";
import type { NextConfig } from "next";
import { withComvi } from "../src/plugin";

describe("withComvi", () => {
  it("an object config → the function form, which returns it with every option of it", async () => {
    const config: NextConfig = { reactStrictMode: true, basePath: "/x" };

    const wrapped = withComvi()(config);

    await expect(wrapped("phase-production-server", { defaultConfig: {} })).resolves.toEqual({
      reactStrictMode: true,
      basePath: "/x",
    });
  });

  it("no config → the function form of an empty config", async () => {
    const wrapped = withComvi({})();

    await expect(wrapped("phase-production-server", { defaultConfig: {} })).resolves.toEqual({});
  });

  it("wraps a function config: Next calls it with the phase, sync or async", async () => {
    const fn = (phase: string) => ({ basePath: `/${phase}` });
    const wrapped = withComvi()(fn);
    expect(typeof wrapped).toBe("function");
    await expect(wrapped("phase-production-build", { defaultConfig: {} })).resolves.toEqual({
      basePath: "/phase-production-build",
    });
    const asyncFn = async () => ({ trailingSlash: true });
    await expect(withComvi()(asyncFn)("x", { defaultConfig: {} })).resolves.toEqual({
      trailingSlash: true,
    });
  });

  // Fix round C8: Next's own `i18n` (the Pages Router's locale routing) consumes the locale
  // prefix before the middleware and the App Router see it.
  it("throws on Next's own i18n option, object and function config", async () => {
    const i18n = { locales: ["en", "de"], defaultLocale: "en" };
    const message = "[@comvi/next] next.config `i18n` is the Pages Router's locale routing";
    await expect(withComvi()({ i18n } as NextConfig)("x", { defaultConfig: {} })).rejects.toThrow(
      message,
    );
    await expect(
      withComvi()(() => ({ i18n }) as NextConfig)("x", { defaultConfig: {} }),
    ).rejects.toThrow(message);
  });
});
