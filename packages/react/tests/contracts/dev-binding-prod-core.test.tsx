/**
 * The BUILT development build of the binding on the BUILT production build of the core: what a
 * Vite dev server loads when it processes the binding itself (`ssr.noExternal`, resolved with
 * the `development` condition) and leaves the core external (resolved without it). The
 * binding's development checks call nothing that only the core's development build defines.
 * Turbo builds before test; a missing dist fails here.
 */
import type { ComponentType, ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { detectGate } from "./detect-gate";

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

type Binding = typeof import("../../src");

describe("the development binding on the production core", () => {
  it("useI18n() renders on the server", async () => {
    const { createI18n, I18nProvider, useI18n } = (await import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../dist/comvi-react.dev.js`).href
    )) as Binding;
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => createElement("p", null, useI18n().t("hi"));
    const html = renderToStaticMarkup(
      createElement(I18nProvider as ComponentType<{ i18n: unknown; children: ReactNode }>, {
        i18n,
        children: createElement(Probe),
      }),
    );
    expect(html).toBe("<p>Hi</p>");
  });

  it("<I18nProvider loading> holds the first paint for the locale detect() switches to", async () => {
    const b = (await import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../dist/comvi-react.dev.js`).href
    )) as Binding;
    expect(await detectGate(b)).toEqual(["wait", "wait", "Привіт"]);
  });
});
