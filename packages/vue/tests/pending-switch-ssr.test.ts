/**
 * A server render of `useI18n("shop")` while a switch is pending: it waits for the switch itself,
 * not only for the loads of its namespace, so the page is in the locale the instance (and its
 * `handover()`) ends in. Another plugin's load that never answers holds nothing.
 */
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import { useI18n, type VueI18n } from "../src";
import type { I18n, I18nOptions, Plugin } from "../src";
import { make, manualLoader, settle } from "./helpers";

const Shop = defineComponent({
  setup() {
    const { t } = useI18n("shop");
    return () => h("p", t("title"));
  },
});
const page = (i: I18n) => renderToString(createSSRApp(Shop).use(i as VueI18n));

const switchTo = (l: string): Plugin => ({ name: "switch", setup: (i) => void i.setLocale(l) });
/** A plugin whose load of a namespace nothing on the page reads is never answered. */
const prefetch: Plugin = { name: "prefetch", setup: (i) => void i.load("help") };

/** An instance on `en`, its own fallback, that a plugin is switching to `uk`; `html()` is undefined until the render ends. */
const starting = async (o: Partial<I18nOptions> = {}) => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    timeZone: "UTC",
    namespaces: ["shop"],
    loader: l.load,
    plugins: [switchTo("uk")],
    ...o,
  });
  let out: string | undefined;
  void page(i18n).then((v) => void (out = v));
  await settle();
  return { l, i18n, html: () => out };
};
const EN = { title: "Store" };
const UK = { title: "Магазин" };

describe("a server render during a pending switch", () => {
  it("the fallback's catalog lands before the target's → the target's text", async () => {
    const { l, i18n, html } = await starting();

    await l.answer("en:shop", EN);
    await l.answer("uk:shop", UK);
    await settle();

    expect(i18n.locale).toBe("uk");
    expect(html()).toContain("Магазин");
    i18n.destroy();
  });

  it("another namespace of the switch lands last → waits for it, and renders the target's text", async () => {
    const { l, i18n, html } = await starting({ namespaces: ["default", "shop"] });

    await l.answer("en:shop", EN);
    await l.answer("en:default");
    await l.answer("uk:shop", UK);
    await settle();
    expect(html()).toBeUndefined();
    await l.answer("uk:default");
    await settle();

    expect(html()).toContain("Магазин");
    i18n.destroy();
  });

  it("the fallback's catalog failed, then the app's setLocale() overtakes the switch → the app's locale", async () => {
    const { l, i18n, html } = await starting();

    await l.fail("en:shop");
    void i18n.setLocale("de");
    await settle();
    expect(html()).toBeUndefined();
    await l.answer("de:shop", { title: "Laden" });
    await settle();

    expect(html()).toContain("Laden");
    i18n.destroy();
  });

  it("the fallback's catalog failed, then the app returns to it → its text, asked for again", async () => {
    const { l, i18n, html } = await starting();

    await l.fail("en:shop");
    void i18n.setLocale("en");
    await settle();
    expect(html()).toBeUndefined();
    await l.answer("en:shop", EN);
    await settle();

    expect(html()).toContain("Store");
    i18n.destroy();
  });

  it("the switch lands, another plugin's prefetch never answers → the render ends", async () => {
    const { l, i18n, html } = await starting({ plugins: [prefetch, switchTo("uk")] });

    await l.answer("en:shop", EN);
    await l.answer("uk:shop", UK);
    await settle();

    expect(l.requested).toContain("en:help");
    expect(html()).toContain("Магазин");
    i18n.destroy();
  });

  it("the switch fails, another plugin's prefetch never answers → the render ends with the fallback's text", async () => {
    const { l, i18n, html } = await starting({ plugins: [prefetch, switchTo("uk")] });

    await l.answer("en:shop", EN);
    await l.fail("uk:shop");
    await settle();

    expect(l.requested).toContain("en:help");
    expect(html()).toContain("Store");
    i18n.destroy();
  });

  // The switch decides a few microtasks after its last load: the wait must not end in between.
  it.each([0, 1, 2, 3, 4])(
    "the app overtakes the switch with a locale its loader has in memory (%i microtasks) → that locale's text",
    async (n) => {
      const l = manualLoader();
      const { i18n, html } = await starting({
        loader: async (locale, ns, signal) => {
          if (locale != "de") return l.load(locale, ns, signal);
          for (let k = 0; k < n; k++) await Promise.resolve();
          return { title: "Laden" };
        },
      });

      await l.fail("en:shop");
      void i18n.setLocale("de");
      await settle();
      await settle();

      expect(i18n.locale).toBe("de");
      expect(html()).toContain("Laden");
      i18n.destroy();
    },
  );

  it("the app returns to the locale on screen as the target lands, a prefetch never answers → the render ends", async () => {
    const { l, i18n, html } = await starting({ plugins: [prefetch, switchTo("uk")] });
    await l.answer("en:shop", EN);
    let back = 0;
    i18n.on(() => {
      if (i18n.has("title", { ns: "shop", locale: "uk", fallback: false }) && !back++)
        void i18n.setLocale("en");
    });

    await l.answer("uk:shop", UK);
    await settle();

    expect(back).toBeGreaterThan(0);
    expect(i18n.locale).toBe("en");
    expect(html()).toContain("Store");
    i18n.destroy();
  });

  it("destroyed while the switch is pending → the render ends", async () => {
    const { l, i18n, html } = await starting();

    await l.answer("en:shop", EN);
    i18n.destroy();
    await settle();

    expect(html()).toContain("Store");
  });
});
