/**
 * `useI18n("shop")` in the browser while the switch a plugin started is pending: the fallback's
 * catalog failed and the target's is in, but another namespace of the switch still loads. The text
 * comes with the switch, so the placeholder stays; keys never show. And a hydration started in that
 * state renders what the server did.
 */
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import { createI18n, handover, useI18n, type I18nOptions, type Plugin } from "../src";
import { make, manualLoader, mountWith, settle, vueWarnings } from "./helpers";

const toFr: Plugin = { name: "switch", setup: (i) => void i.setLocale("fr") };

const Shop = defineComponent({
  setup() {
    const { t, isReady, isLoading, isFetching } = useI18n("shop");
    return () =>
      h("p", [
        isReady.value ? t("title") : isLoading.value ? "Loading…" : "unavailable",
        isFetching.value ? h("i") : null,
      ]);
  },
});

it("the target's catalog lands before the rest of the switch → loading, then the target's text", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [toFr],
  });
  const w = mountWith(i18n, Shop);

  await l.fail("en:shop");
  await l.answer("en:default");
  await l.answer("fr:shop", { title: "Boutique" });
  const pending = w.text();
  await l.answer("fr:default");

  expect(pending).toBe("Loading…");
  expect(w.text()).toBe("Boutique");
  w.unmount();
});

describe("a hydration while a plugin's switch is pending", () => {
  const OPTS: I18nOptions = { locale: "en", fallbackLocale: "en", timeZone: "UTC" };

  /** The server's page in `en` (its `shop` as given, `undefined` fails) and the browser's first render. */
  const hydrate = async (
    shop?: Record<string, string>,
    inline: I18nOptions["catalogs"] = {},
    more: Partial<I18nOptions> = {},
  ) => {
    const server = createI18n({
      ...OPTS,
      ...more,
      catalogs: inline,
      loader: async (_l, n) => {
        if (n == "shop" && !shop) throw new Error("down");
        return n == "shop" ? shop! : {};
      },
      onError() {},
    });
    await server.load("shop");
    const html = await renderToString(createSSRApp(Shop).use(server));
    const payload = JSON.parse(JSON.stringify(handover(server)));
    const el = document.createElement("div");
    el.innerHTML = html;
    const l = manualLoader();
    const { i18n } = make({ ...OPTS, ...more, loader: l.load, plugins: [toFr], ...payload });
    const app = createSSRApp(Shop).use(i18n);
    const warnings = await vueWarnings(() => void app.mount(el));
    await settle();
    return { html, warnings, el, l, app };
  };

  it("a namespace handed over as `null` → the server's branch, no mismatch; then loading until the switch lands", async () => {
    const { html, warnings, el, l, app } = await hydrate();

    await l.answer("fr:shop", { title: "Boutique" });
    const pending = el.textContent;
    await l.answer("fr:default");

    expect(html).toContain("unavailable");
    expect(warnings).toEqual([]);
    expect(pending).toBe("Loading…");
    expect(el.textContent).toBe("Boutique");
    app.unmount();
  });

  it("a namespace handed over as `null` with the target's catalog beside it → the server's branch, no mismatch", async () => {
    const { html, warnings, el, l, app } = await hydrate(undefined, {
      shop: { fr: { title: "Boutique" } },
    });

    await l.answer("fr:default");

    expect(html).toContain("unavailable");
    expect(warnings).toEqual([]);
    expect(el.textContent).toBe("Boutique");
    app.unmount();
  });

  it("a namespace with text and an `isFetching` spinner → no spinner at hydration, no mismatch", async () => {
    const { html, warnings, app } = await hydrate({ title: "Store" });

    expect(html).toContain("Store");
    expect(html).not.toContain("<i>");
    expect(warnings).toEqual([]);
    app.unmount();
  });

  describe("the namespace is in the `namespaces` option, so the switch loads it from the start", () => {
    const pinned: Partial<I18nOptions> = { namespaces: ["default", "shop"] };

    it("text and an `isFetching` spinner → the server's text, no mismatch; then the spinner until the switch lands", async () => {
      const { html, warnings, el, l, app } = await hydrate({ title: "Store" }, {}, pinned);

      const pending = el.innerHTML;
      await l.answer("fr:shop", { title: "Boutique" });
      await l.answer("fr:default");

      expect(html).not.toContain("<i>");
      expect(warnings).toEqual([]);
      expect(pending).toBe("<p>Store<i></i></p>");
      expect(el.innerHTML).toMatch(/^<p>Boutique(<!---->)?<\/p>$/);
      app.unmount();
    });

    it("handed over as `null` → the server's branch, no mismatch; then loading until the switch lands", async () => {
      const { html, warnings, el, l, app } = await hydrate(undefined, {}, pinned);

      const pending = el.textContent;
      await l.answer("fr:shop", { title: "Boutique" });
      await l.answer("fr:default");

      expect(html).toContain("unavailable");
      expect(warnings).toEqual([]);
      expect(pending).toBe("Loading…");
      expect(el.textContent).toBe("Boutique");
      app.unmount();
    });

    it("the switch goes to the fallback locale, which failed on the server too → the server's branch, no mismatch", async () => {
      const { html, warnings, el, l, app } = await hydrate(
        undefined,
        {},
        { ...pinned, fallbackLocale: "fr" },
      );

      const pending = el.textContent;
      await l.answer("fr:shop", { title: "Boutique" });

      expect(html).toContain("unavailable");
      expect(warnings).toEqual([]);
      expect(pending).toBe("Loading…");
      expect(el.textContent).toBe("Boutique");
      app.unmount();
    });
  });
});
