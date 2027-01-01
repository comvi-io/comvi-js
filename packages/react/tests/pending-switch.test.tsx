/**
 * `useI18n("shop")` in the browser while the switch a plugin started is pending: the fallback's
 * catalog failed and the target's is in, but another namespace of the switch still loads. The text
 * comes with the switch, so the placeholder stays; keys never show. And a hydration started in that
 * state renders what the server did.
 */
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { handover } from "@comvi/core/ssr";
import {
  createI18n,
  I18nProvider,
  useI18n,
  type I18n,
  type I18nOptions,
  type Plugin,
} from "../src";
import { make, manualLoader } from "./helpers";

const toFr: Plugin = { name: "switch", setup: (i) => void i.setLocale("fr") };

const Shop = () => {
  const { t, isReady, isLoading, isFetching } = useI18n("shop");
  return (
    <p>
      {isReady ? (t("title") as string) : isLoading ? "Loading…" : "unavailable"}
      {isFetching && <i />}
    </p>
  );
};
const ui = (i18n: I18n) => (
  <I18nProvider i18n={i18n}>
    <Shop />
  </I18nProvider>
);

it("the target's catalog lands before the rest of the switch → loading, then the target's text", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [toFr],
  });
  const { container } = render(ui(i18n));

  await l.fail("en:shop");
  await l.answer("en:default");
  await l.answer("fr:shop", { title: "Boutique" });
  const pending = container.textContent;
  await l.answer("fr:default");

  expect(pending).toBe("Loading…");
  expect(container.textContent).toBe("Boutique");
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
    const html = renderToString(ui(server));
    const payload = JSON.parse(JSON.stringify(handover(server)));
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.append(el);
    const l = manualLoader();
    const { i18n } = make({ ...OPTS, ...more, loader: l.load, plugins: [toFr], ...payload });
    const mismatches: unknown[] = [];
    const err = vi.spyOn(console, "error").mockImplementation((e) => void mismatches.push(e));
    const root = await act(async () =>
      hydrateRoot(el, ui(i18n), { onRecoverableError: (e) => mismatches.push(e) }),
    );
    err.mockRestore();
    return { html, mismatches, el, l, root };
  };

  it("a namespace handed over as `null` → the server's branch, no mismatch; then loading until the switch lands", async () => {
    const { html, mismatches, el, l, root } = await hydrate();

    await l.answer("fr:shop", { title: "Boutique" });
    const pending = el.textContent;
    await l.answer("fr:default");

    expect(html).toContain("unavailable");
    expect(mismatches).toEqual([]);
    expect(pending).toBe("Loading…");
    expect(el.textContent).toBe("Boutique");
    await act(async () => root.unmount());
  });

  it("a namespace handed over as `null` with the target's catalog beside it → the server's branch, no mismatch", async () => {
    const { html, mismatches, el, l, root } = await hydrate(undefined, {
      shop: { fr: { title: "Boutique" } },
    });

    await l.answer("fr:default");

    expect(html).toContain("unavailable");
    expect(mismatches).toEqual([]);
    expect(el.textContent).toBe("Boutique");
    await act(async () => root.unmount());
  });

  it("a namespace with text and an `isFetching` spinner → no spinner at hydration, no mismatch", async () => {
    const { html, mismatches, root } = await hydrate({ title: "Store" });

    expect(html).toContain("Store");
    expect(html).not.toContain("<i>");
    expect(mismatches).toEqual([]);
    await act(async () => root.unmount());
  });

  describe("the namespace is in the `namespaces` option, so the switch loads it from the start", () => {
    const pinned: Partial<I18nOptions> = { namespaces: ["default", "shop"] };

    it("text and an `isFetching` spinner → the server's text, no mismatch; then the spinner until the switch lands", async () => {
      const { html, mismatches, el, l, root } = await hydrate({ title: "Store" }, {}, pinned);

      const pending = el.innerHTML;
      await l.answer("fr:shop", { title: "Boutique" });
      await l.answer("fr:default");

      expect(html).not.toContain("<i>");
      expect(mismatches).toEqual([]);
      expect(pending).toBe("<p>Store<i></i></p>");
      expect(el.innerHTML).toMatch(/^<p>Boutique(<!---->)?<\/p>$/);
      await act(async () => root.unmount());
    });

    it("handed over as `null` → the server's branch, no mismatch; then loading until the switch lands", async () => {
      const { html, mismatches, el, l, root } = await hydrate(undefined, {}, pinned);

      const pending = el.textContent;
      await l.answer("fr:shop", { title: "Boutique" });
      await l.answer("fr:default");

      expect(html).toContain("unavailable");
      expect(mismatches).toEqual([]);
      expect(pending).toBe("Loading…");
      expect(el.textContent).toBe("Boutique");
      await act(async () => root.unmount());
    });

    it("the switch goes to the fallback locale, which failed on the server too → the server's branch, no mismatch", async () => {
      const { html, mismatches, el, l, root } = await hydrate(
        undefined,
        {},
        { ...pinned, fallbackLocale: "fr" },
      );

      const pending = el.textContent;
      await l.answer("fr:shop", { title: "Boutique" });

      expect(html).toContain("unavailable");
      expect(mismatches).toEqual([]);
      expect(pending).toBe("Loading…");
      expect(el.textContent).toBe("Boutique");
      await act(async () => root.unmount());
    });
  });
});
