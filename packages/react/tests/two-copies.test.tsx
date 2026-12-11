/**
 * Two copies of `@comvi/react` in one app (two versions installed side by side, or a
 * package that bundles its own): `<I18nProvider>` of one copy and a hook of the other see
 * two different React contexts, so the hook finds no provider. Development names the two
 * copies, not a missing provider; a hook with no provider of either copy above still says
 * there is none. A second copy is a second instance of the binding module (`?copy`).
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createI18n, I18nProvider, T, useI18n, useLocale } from "../src";

/** A second instance of the binding module: what a second installed copy of the package is. */
const copy = (): Promise<typeof import("../src/binding")> =>
  import("../src/binding.ts?copy" as string);

/** The same module evaluated again, as an HMR update does (each query is a new evaluation). */
const reevaluations = [
  () => import("../src/binding.ts?hmr0" as string),
  () => import("../src/binding.ts?hmr1" as string),
  () => import("../src/binding.ts?hmr2" as string),
  () => import("../src/binding.ts?hmr3" as string),
  () => import("../src/binding.ts?hmr4" as string),
] as (() => Promise<typeof import("../src/binding")>)[];

const thrown = (node: ReactNode): string => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    renderToStaticMarkup(node);
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};

describe("two copies of the binding", () => {
  it("a hook of one copy under the provider of the other names the two copies", async () => {
    const other = await copy();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{useI18n().t("hi")}</p>;
    const message = thrown(
      <other.I18nProvider i18n={i18n}>
        <Probe />
      </other.I18nProvider>,
    );
    expect(message).toMatch(/^\[@comvi\/react\] two copies of @comvi\/react/);
  });

  it("<T> of one copy under the provider of the other names the two copies", async () => {
    const other = await copy();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const message = thrown(
      <other.I18nProvider i18n={i18n}>
        <T i18nKey="hi" />
      </other.I18nProvider>,
    );
    expect(message).toMatch(/^\[@comvi\/react\] two copies of @comvi\/react/);
  });

  it("useLocale() of one copy under the provider of the other names the two copies", async () => {
    const other = await copy();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{useLocale()}</p>;
    const message = thrown(
      <other.I18nProvider i18n={i18n}>
        <Probe />
      </other.I18nProvider>,
    );
    expect(message).toMatch(/^\[@comvi\/react\] two copies of @comvi\/react/);
  });

  it("useLocale() with no provider of either copy above stays the empty locale", async () => {
    await copy();
    const Probe = () => <p>{useLocale() || "none"}</p>;
    expect(renderToStaticMarkup(<Probe />)).toBe("<p>none</p>");
  });

  it("evaluating the module again (HMR) does not grow the page-wide registry", async () => {
    const key = Symbol.for("@comvi/react.anyCopy:context");
    const size = () => {
      const r = (globalThis as Record<symbol, unknown>)[key];
      return Array.isArray(r) ? r.length : r ? 1 : 0;
    };
    await copy();
    const before = size();
    let last = await copy();
    for (const evaluate of reevaluations) last = await evaluate();
    expect(size()).toBe(before);
    // And the last evaluation still tells two copies from a missing provider.
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{useLocale()}</p>;
    expect(
      thrown(
        <last.I18nProvider i18n={i18n}>
          <Probe />
        </last.I18nProvider>,
      ),
    ).toMatch(/^\[@comvi\/react\] two copies of @comvi\/react/);
  });

  it("a value another generation left under the old shared key breaks nothing (lot 0e item 10)", async () => {
    // An unreleased generation kept an array under Symbol.for("@comvi/react"); the key of the
    // shared context names its shape, so neither reads the other's value.
    const g = globalThis as Record<symbol, unknown>;
    const old = Symbol.for("@comvi/react");
    const had = old in g;
    const was = g[old];
    g[old] = [];
    try {
      const other = (await import(
        "../src/binding.ts?legacy" as string
      )) as typeof import("../src/binding");
      const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
      const Probe = () => <p>{other.useI18n().t("hi") as string}</p>;
      expect(
        renderToStaticMarkup(
          <other.I18nProvider i18n={i18n}>
            <Probe />
          </other.I18nProvider>,
        ),
      ).toBe("<p>Hi</p>");
      expect(g[old]).toEqual([]);
    } finally {
      if (had) g[old] = was;
      else delete g[old];
    }
  });

  it("with no provider of either copy above, the hook says there is no provider", async () => {
    await copy();
    const Probe = () => <p>{useI18n().locale}</p>;
    expect(thrown(<Probe />)).toBe("[@comvi/react] no <I18nProvider> above this component");
  });

  it("the copy's own provider still serves its own hooks", async () => {
    const other = await copy();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{other.useI18n().t("hi") as string}</p>;
    expect(
      renderToStaticMarkup(
        <I18nProvider i18n={i18n}>
          <other.I18nProvider i18n={i18n}>
            <Probe />
          </other.I18nProvider>
        </I18nProvider>,
      ),
    ).toBe("<p>Hi</p>");
  });
});

describe("the package an app installed names every report (release review R, B8)", () => {
  it("a core report in a React app says [@comvi/react]", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const i18n = createI18n({ locale: "en", messages: { en: {} } });
    i18n.t("nope");
    expect(String(err.mock.calls[0]?.[0])).toMatch(/^\[@comvi\/react\] missing_key "nope"/);
    err.mockRestore();
  });
});
