/**
 * `isFallback` of `useI18n()` (owner decision 2026-12-08): the text renders from a fallback
 * locale's catalog alone — no catalog of the locale's own chain (it and its parents) is in.
 * Through a real instance, a loader the test answers, the installed plugin and a component's `useI18n()`.
 */
import { defineComponent } from "vue";
import { describe, expect, it } from "vitest";
import { useI18n, type I18nOptions, type UseI18n } from "../src";
import { make, manualLoader, mountWith, settle } from "./helpers";

/** Mounts a component calling `useI18n(ns)` under a `uk` instance falling back to `en`. */
const setup = async (o: Partial<I18nOptions>, ns?: string) => {
  const l = manualLoader();
  const { i18n } = make({ locale: "uk", fallbackLocale: "en", loader: l.load, ...o });
  let u!: UseI18n<string>;
  const C = defineComponent({
    setup() {
      u = useI18n(ns);
      return () => null;
    },
  });
  mountWith(i18n, C);
  await settle();
  const read = () => ({
    ready: u.isReady.value,
    fetching: u.isFetching.value,
    fallback: u.isFallback.value,
  });
  return { i18n, l, read };
};

describe("useI18n(ns).isFallback", () => {
  it("own catalog failed, the fallback's in → ready and fallback, nothing fetching", async () => {
    const { l, read } = await setup({}, "shop");
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("own catalog still loading, the fallback's landed → fallback while fetching", async () => {
    const { l, read } = await setup({}, "shop");

    await l.answer("en:shop", { title: "Shop" });

    expect(read()).toEqual({ ready: true, fetching: true, fallback: true });
  });

  it("a successful i18n.load(ns) retry → false", async () => {
    const { i18n, l, read } = await setup({}, "shop");
    await l.answer("en:shop", { title: "Shop" });
    await l.fail("uk:shop");
    void i18n.load("shop");
    await settle();

    await l.answer("uk:shop", { title: "Магазин" });

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("a parent's catalog in place (pt for pt-BR) → false", async () => {
    const { l, read } = await setup({ locale: "pt-BR" }, "shop");
    await l.answer("en:shop", { title: "Shop" });
    await l.answer("pt:shop", { title: "Loja" });

    await l.fail("pt-BR:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("no fallback locale configured, own catalog failed → false (not ready)", async () => {
    const { l, read } = await setup({ fallbackLocale: undefined }, "shop");

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: false, fetching: false, fallback: false });
  });

  it("the locale is the fallback locale → false", async () => {
    const { l, read } = await setup({ locale: "en" }, "shop");

    await l.answer("en:shop", { title: "Shop" });

    expect(read()).toEqual({ ready: true, fetching: false, fallback: false });
  });

  it("useI18n() over several namespaces, one fallback-only → true", async () => {
    const { l, read } = await setup({ namespaces: ["default", "shop"] });
    await l.answer("uk:default", { title: "Привіт" });
    await l.answer("en:default", { title: "Hello" });
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("useI18n() over several namespaces: one fallback-only while another is still loading → true, not ready", async () => {
    const { l, read } = await setup({ namespaces: ["default", "shop"] });
    await l.answer("en:shop", { title: "Shop" });

    await l.fail("uk:shop");

    // `default` has no catalog yet: the scope is not ready, and `shop` already renders from
    // the fallback locale's catalog alone.
    expect(read()).toEqual({ ready: false, fetching: true, fallback: true });
  });

  it("a server's null slot for the locale beside the fallback's catalog → true", async () => {
    const { read } = await setup(
      { catalogs: { shop: { uk: null, en: { title: "Shop" } } } },
      "shop",
    );

    expect(read()).toEqual({ ready: true, fetching: false, fallback: true });
  });

  it("a switch after which one namespace has a fallback locale's catalog alone → true", async () => {
    const { i18n, read } = await setup(
      {
        loader: undefined,
        catalogs: {
          default: { uk: { hi: "Привіт" }, de: { hi: "Hallo" } },
          shop: { uk: { title: "Магазин" }, en: { title: "Shop" } },
        },
      },
      "shop",
    );
    const before = read().fallback;

    const failed = await i18n.setLocale("de");
    await settle();

    expect([before, failed, read()]).toEqual([
      false,
      undefined,
      { ready: true, fetching: false, fallback: true },
    ]);
  });
});
