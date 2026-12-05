/**
 * The BUILT binding in development (`esm-env` DEV) on the BUILT production build of the core:
 * what a SvelteKit `vite dev` server loads by default — vite-plugin-svelte processes the binding
 * (its `svelte` export, resolved with the `development` condition) and the core stays external
 * (resolved without it). The binding's development checks call nothing that only the core's
 * development build defines. Turbo builds before test; a missing dist fails here.
 */
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";

// Every core entry the binding imports resolves to the production build.
const { prod } = vi.hoisted(() => ({
  prod: async (entry: string) => {
    const { pathToFileURL } = await import("node:url");
    return import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../../core/dist/${entry}.js`).href
    );
  },
}));
vi.mock("@comvi/core", () => prod("comvi-core"));
vi.mock("@comvi/core/internal", () => prod("comvi-core-internal"));
vi.mock("@comvi/core/cdn", () => prod("comvi-core-cdn"));
vi.mock("@comvi/core/plugins", () => prod("comvi-core-plugins"));
vi.mock("@comvi/core/devtools", () => prod("comvi-core-devtools"));
vi.mock("@comvi/core/format", () => prod("comvi-core-format"));
vi.mock("@comvi/core/ssr", () => prod("comvi-core-ssr"));

describe("the development binding on the production core", () => {
  it("useI18n() renders on the server", async () => {
    const { createI18n } = await import("@comvi/core");
    const { default: DistApp } = await import("../fixtures/DistApp.svelte");
    const i18n = createI18n({ locale: "en", timeZone: "UTC", messages: { en: { hi: "Hi" } } });
    expect(render(DistApp, { props: { i18n } }).body.replace(/<!--.*?-->/g, "")).toBe("<p>Hi</p>");
  });
});
