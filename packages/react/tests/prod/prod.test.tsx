/**
 * The production arms (`__DEV__` false), at source level: a hook outside a provider still
 * fails (React's own TypeError, no diagnostic text shipped), and the same app renders the
 * same markup as in development — diagnostics never change what renders.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createI18n, I18nHandover, I18nProvider, T, useI18n } from "../../src";

describe("production", () => {
  // Release review: two copies of the binding crashed production with React's
  // `TypeError: c is not iterable`; production now throws one stable, searchable error (it
  // cannot tell the two cases apart: the development check that can is not shipped).
  it.each([
    ["a hook outside a provider", false],
    ["a hook of one copy under the provider of another", true],
  ])("%s throws the stable no_provider error", async (_why, twoCopies) => {
    const other = (await import(
      "../../src/binding.ts?prodcopy" as string
    )) as typeof import("../../src/binding");
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{useI18n().t("hi")}</p>;
    vi.spyOn(console, "error").mockImplementation(() => {});
    let message = "";
    try {
      renderToStaticMarkup(
        twoCopies ? (
          <other.I18nProvider i18n={i18n}>
            <Probe />
          </other.I18nProvider>
        ) : (
          <Probe />
        ),
      );
    } catch (e) {
      message = String(e);
    }
    expect(message).toBe("Error: [@comvi/react] two copies? (no_provider)");
  });

  it("renders the development markup: rich text, plural, handover, a tag without handler", () => {
    const warn = vi.spyOn(console, "warn");
    const i18n = createI18n({
      locale: "en",
      messages: {
        en: { m: "<b>{n, plural, one {# item} other {# items}}</b> <i>x</i>" },
        de: { m: "<b>{n} Artikel</b>" },
      },
    });
    const out = renderToStaticMarkup(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" n={2} b={(c: ReactNode) => <b>{c}</b>} />|
        <I18nHandover locale="de">
          <T i18nKey="m" n={3} b={(c: ReactNode) => <b>{c}</b>} />
        </I18nHandover>
      </I18nProvider>,
    );
    expect(out).toBe("<b>2 items</b> x|<b>3 Artikel</b>");
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["!!", ""])(
    "<I18nHandover locale=%j> throws a RangeError naming the tag only, nothing published (lot 4d)",
    (bad) => {
      const i18n = createI18n({ locale: "en", messages: { en: {} } });
      const set = vi.spyOn(i18n, "setLocale");
      let e: unknown;
      try {
        renderToStaticMarkup(
          <I18nProvider i18n={i18n}>
            <I18nHandover locale={bad}>
              <p>x</p>
            </I18nHandover>
          </I18nProvider>,
        );
      } catch (x) {
        e = x;
      }
      expect(e).toBeInstanceOf(RangeError);
      expect((e as Error).message).toBe(bad);
      expect(set).not.toHaveBeenCalled();
    },
  );
});
