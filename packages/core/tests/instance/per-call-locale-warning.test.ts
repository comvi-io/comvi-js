/**
 * `t(key, { locale })` reads only catalogs already in place. A development build warns once per
 * (instance, locale, namespace) when the call's locale has no catalog and nothing loads it.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { make, manualLoader } from "./helpers";

let warn: MockInstance;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const lines = () => warn.mock.calls.map((c) => c[0] as string);

describe("development per-call locale warning (COMVI-127)", () => {
  it("per-call locale with no catalog and nobody loading it → one warning for repeated calls", () => {
    const { load } = manualLoader();
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { title: "T" } },
      loader: load,
    });

    const out = [
      i18n.t("title", { locale: "de" }),
      i18n.t("title", { locale: "de" }),
      i18n.t("other", { locale: "de" }),
    ];

    expect(out).toEqual(["title", "title", "other"]);
    expect(lines()).toEqual([
      expect.stringContaining('with the locale "de" (namespace "default")'),
    ]);
    expect(load).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it("another locale warns separately", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    i18n.t("title", { locale: "de" });
    i18n.t("title", { locale: "fr" });

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("the catalog is in place (inline messages) → no warning", () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: { title: "T" }, de: { title: "D" } },
    });

    expect(i18n.t("title", { locale: "de" })).toBe("D");
    expect(warn).not.toHaveBeenCalled();
  });

  it("the catalog is added with add() → no warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
    i18n.add("de", { title: "D" });

    expect(i18n.t("title", { locale: "de" })).toBe("D");
    expect(warn).not.toHaveBeenCalled();
  });

  it("the locale is a fallback locale the loader is loading → no warning while it loads", () => {
    const { load } = manualLoader();
    const { i18n } = make({ locale: "en", fallbackLocale: "de", loader: load });

    i18n.t("title", { locale: "de" });

    expect(load).toHaveBeenCalledWith("de", "default", expect.anything());
    expect(warn).not.toHaveBeenCalled();
  });

  it("the call's locale is the instance's own locale → no warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    i18n.t("title", { locale: "en" });
    i18n.t("missing", { locale: "en" });

    expect(warn).not.toHaveBeenCalled();
  });
});
