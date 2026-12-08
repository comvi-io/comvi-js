/**
 * `isFallback` of `useI18n()` (owner decision 2026-12-08): the text renders from a fallback
 * locale's catalog alone — no catalog of the locale's own chain (it and its parents) is in.
 * Through a real instance, a loader the test answers, the real provider and hook.
 */
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  I18nHandover,
  I18nProvider,
  useI18n,
  type CatalogInput,
  type I18n,
  type I18nOptions,
  type UseI18n,
} from "../src";
import { make, manualLoader } from "./helpers";

/** Renders a probe of `useI18n(ns)`; the reader returns the latest render's flags. */
const capture = (
  i18n: I18n,
  ns?: string,
  catalogs?: Record<string, Record<string, CatalogInput | null>>,
) => {
  const seen: UseI18n<string>[] = [];
  const Probe = () => {
    seen.push(useI18n(ns));
    return null;
  };
  render(
    <I18nProvider i18n={i18n}>
      {catalogs ? (
        <I18nHandover catalogs={catalogs}>
          <Probe />
        </I18nHandover>
      ) : (
        <Probe />
      )}
    </I18nProvider>,
  );
  return () => {
    const u = seen[seen.length - 1];
    return { ready: u.isReady, fetching: u.isFetching, fallback: u.isFallback };
  };
};

const setup = (o: Partial<I18nOptions>, ns?: string) => {
  const l = manualLoader();
  const { i18n } = make({ locale: "uk", fallbackLocale: "en", loader: l.load, ...o });
  return { i18n, l, read: capture(i18n, ns) };
};

describe("useI18n(ns).isFallback", () => {
  it("own catalog failed, the fallback's in → ready and fallback, nothing fetching", async () => {
    const { l, read } = setup({}, "shop");
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("own catalog still loading, the fallback's landed → fallback while fetching", async () => {
    const { l, read } = setup({}, "shop");

    await l.answer("en:shop", { title: "Shop" });

    expect(read()).toEqual({ ready: true, fetching: true, fallback: true });
  });

  it("a successful i18n.load(ns) retry → false", async () => {
    const { i18n, l, read } = setup({}, "shop");
    await l.answer("en:shop", { title: "Shop" });
    await l.fail("uk:shop");
    await act(async () => void i18n.load("shop"));

    await l.answer("uk:shop", { title: "Магазин" });

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("a parent's catalog in place (pt for pt-BR) → false", async () => {
    const { l, read } = setup({ locale: "pt-BR" }, "shop");
    await l.answer("en:shop", { title: "Shop" });
    await l.answer("pt:shop", { title: "Loja" });

    await l.fail("pt-BR:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("no fallback locale configured, own catalog failed → false (not ready)", async () => {
    const { l, read } = setup({ fallbackLocale: undefined }, "shop");

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: false, fetching: false, fallback: false });
  });

  it("the locale is the fallback locale → false", async () => {
    const { l, read } = setup({ locale: "en" }, "shop");

    await l.answer("en:shop", { title: "Shop" });

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("useI18n() over several namespaces, one fallback-only → true", async () => {
    const { l, read } = setup({ namespaces: ["default", "shop"] });
    await l.answer("uk:default", { title: "Привіт" });
    await l.answer("en:default", { title: "Hello" });
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("useI18n() over several namespaces: one fallback-only while another is still loading → true, not ready", async () => {
    const { l, read } = setup({ namespaces: ["default", "shop"] });
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    // `default` has no catalog yet: the scope is not ready, and `shop` already renders from
    // the fallback locale's catalog alone.
    expect(read()).toEqual({ ready: false, fetching: true, fallback: true });
  });

  it("a server's null slot for the locale beside the fallback's catalog (createI18n) → true", () => {
    const l = manualLoader();
    const { i18n } = make({
      locale: "uk",
      fallbackLocale: "en",
      loader: l.load,
      catalogs: { shop: { uk: null, en: { title: "Shop" } } },
    });

    expect(capture(i18n, "shop")()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("a null slot handed over through <I18nHandover catalogs> → true", () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "uk", fallbackLocale: "en", loader: l.load });

    const read = capture(i18n, "shop", { shop: { uk: null, en: { title: "Shop" } } });

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("a switch after which one namespace has a fallback locale's catalog alone → true", async () => {
    const { i18n } = make({
      locale: "uk",
      fallbackLocale: "en",
      catalogs: {
        default: { uk: { hi: "Привіт" }, de: { hi: "Hallo" } },
        shop: { uk: { title: "Магазин" }, en: { title: "Shop" } },
      },
    });
    const read = capture(i18n, "shop");
    const before = read().fallback;
    let failed: unknown;

    await act(async () => void (failed = await i18n.setLocale("de")));

    expect([before, failed, read()]).toEqual([
      false,
      undefined,
      { ready: true, fetching: false, fallback: true },
    ]);
  });
});
