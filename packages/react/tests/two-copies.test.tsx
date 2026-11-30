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
import { createI18n, I18nProvider, T, useI18n } from "../src";

/** A second instance of the binding module: what a second installed copy of the package is. */
const copy = (): Promise<typeof import("../src/binding")> =>
  import("../src/binding.ts?copy" as string);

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
