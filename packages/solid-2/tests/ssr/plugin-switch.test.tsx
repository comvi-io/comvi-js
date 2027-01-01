/**
 * A server render of an instance whose plugin started a switch in `setup`, with the target's
 * catalog in place: nothing of the namespace loads, so the render waits for the switch itself,
 * and no longer than that.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { I18nOptions } from "../../src";
import { make, manualLoader, tick } from "../helpers";

let server: typeof import("./render.server");
beforeAll(async () => {
  server = await import("./render.server");
}, 30_000);

/** An instance on `en` that a plugin is switching to `uk`; every request waits for the test. */
const starting = (o: Partial<I18nOptions>) => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    timeZone: "UTC",
    loader: l.load,
    plugins: [{ name: "switch", setup: (i) => void i.setLocale("uk") }],
    ...o,
  });
  return { l, i18n };
};

describe("a server render during a plugin's switch", () => {
  const shop = { uk: { title: "Магазин" } };

  it("of an inline target catalog → waits for the switch and renders its locale", async () => {
    const { l, i18n } = starting({ catalogs: { shop } });

    const page = server.page(i18n, "shop");
    await tick();
    await l.answer("uk:default");

    expect(await page).toContain("Магазин");
    expect(l.requested).toEqual(["uk:default"]);
    i18n.destroy();
  });

  it("with a prefetch of another namespace still loading → ends when the switch lands", async () => {
    const { l, i18n } = starting({
      fallbackLocale: "en",
      catalogs: { shop },
      plugins: [
        { name: "prefetch", setup: (i) => void i.load("help") },
        { name: "switch", setup: (i) => void i.setLocale("uk") },
      ],
    });

    const page = server.page(i18n, "shop");
    await tick();
    await l.answer("en:default");
    await l.answer("uk:default");
    await l.answer("en:shop", { title: "Store" });

    // `en:help` is never answered.
    expect(l.requested).toContain("en:help");
    expect(await page).toContain("Магазин");
    i18n.destroy();
  });

  it("whose switch fails → renders the `locale` option's text", async () => {
    const { l, i18n } = starting({ catalogs: { shop } });

    const page = server.page(i18n, "shop");
    await tick();
    await l.fail("uk:default");
    await l.answer("en:default");
    await l.answer("en:shop", { title: "Store" });

    expect(await page).toContain("Store");
    i18n.destroy();
  });

  it("with the `locale` option's text in place → renders at once, as without a switch", () => {
    const { i18n } = starting({ catalogs: { shop: { ...shop, en: { title: "Store" } } } });

    expect(server.sync(i18n, "shop")).toContain("Store");
    i18n.destroy();
  });

  it("destroyed before the switch decides → ends", async () => {
    const { i18n } = starting({ catalogs: { shop } });

    const page = server.page(i18n, "shop");
    await tick();
    i18n.destroy();

    expect(await page).toContain("title");
  });
});
