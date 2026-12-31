/**
 * The BUILT production build of the binding on the BUILT development build of the core: a
 * bundler that resolves the core with the `development` condition and a prebuilt binding
 * without it. Whatever the binding reads from the core exists in both of the core's builds.
 * Turbo builds before test; a missing dist fails here.
 */
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { detectGate } from "./detect-gate";

// Every core entry the binding imports resolves to the development build.
const { dev } = vi.hoisted(() => ({
  dev: async (entry: string) => {
    const { pathToFileURL } = await import("node:url");
    return import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../../core/dist/${entry}.dev.js`).href
    );
  },
}));
vi.mock("@comvi/core", () => dev("comvi-core"));
vi.mock("@comvi/core/internal", () => dev("comvi-core-internal"));
vi.mock("@comvi/core/cdn", () => dev("comvi-core-cdn"));
vi.mock("@comvi/core/plugins", () => dev("comvi-core-plugins"));
vi.mock("@comvi/core/devtools", () => dev("comvi-core-devtools"));
vi.mock("@comvi/core/format", () => dev("comvi-core-format"));
vi.mock("@comvi/core/ssr", () => dev("comvi-core-ssr"));

describe("the production binding on the development core", () => {
  it("<I18nProvider loading> holds the first paint for the locale detect() switches to", async () => {
    const b = (await import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../dist/comvi-solid-2.js`).href
    )) as typeof import("../../src");
    expect(await detectGate(b)).toEqual(["wait", "wait", "Привіт"]);
  });
});
