/**
 * The page's script of a saved catalog (`hotClient`) over real instances of the core's
 * development build, and the fingerprint both sides compare. The server's side runs on a real
 * Vite in the tests of `@comvi/vite-plugin`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../core/src/instance";
import { fingerprint, hotClient, type CatalogUpdate } from "../src/hot";
import { localeKey } from "../src/v2/local";

type Catalog = Record<string, string>;

describe("hotClient", () => {
  let page: { location: { reload(): void }; __COMVI_DEV__?: Set<never> };
  let save: (pair: string, messages: Catalog, served: Record<string, Catalog[]>) => void;
  const reloads = () => vi.mocked(page.location.reload).mock.calls.length;

  beforeEach(() => {
    page = { location: { reload: vi.fn() } };
    vi.stubGlobal("window", page);
  });

  /** Runs the script as the dev server's client does. */
  function run(): void {
    let listener: (update: CatalogUpdate) => void;
    hotClient({ on: (_event, on) => (listener = on) }, fingerprint, localeKey, page);
    save = (pair, messages, served) =>
      listener({
        pair,
        messages,
        served: Object.fromEntries(
          Object.entries(served).map(([name, versions]) => [name, versions.map(fingerprint)]),
        ),
      });
  }

  it("a catalog the instance holds as served → the new messages, no reload", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(i18n.t("hi")).toBe("New");
    expect(reloads()).toBe(0);
  });

  it("a key removed from the file → a missing key, not its old text", () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi", gone: "Old" } },
      onError: () => {},
    });
    run();

    save("en:default", { hi: "Hi" }, { "en:default": [{ hi: "Hi", gone: "Old" }, { hi: "Hi" }] });

    expect(i18n.t("gone")).toBe("gone");
    expect(i18n.t("hi")).toBe("Hi");
  });

  it("a removed key put back → its text again", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi", back: "Text" } } });
    run();
    const both = { hi: "Hi", back: "Text" };
    save("en:default", { hi: "Hi" }, { "en:default": [both, { hi: "Hi" }] });

    save("en:default", both, { "en:default": [both, { hi: "Hi" }] });

    expect(i18n.t("back")).toBe("Text");
    expect(reloads()).toBe(0);
  });

  it("a key named `constructor` removed from the file → a missing key", () => {
    const old = { hi: "Hi", constructor: "Builder" } as unknown as Catalog;
    const i18n = createI18n({ locale: "en", messages: { en: old }, onError: () => {} });
    run();

    save("en:default", { hi: "Hi" }, { "en:default": [old, { hi: "Hi" }] });

    expect((i18n.t as (key: string) => string)("constructor")).toBe("constructor");
  });

  it("a catalog of another namespace → only that namespace changes", () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      catalogs: { shop: { en: { hi: "Shop" } } },
    });
    run();

    save(
      "en:shop",
      { hi: "Store" },
      { "en:default": [{ hi: "Hi" }], "en:shop": [{ hi: "Shop" }, { hi: "Store" }] },
    );

    expect(i18n.t("hi", { ns: "shop" })).toBe("Store");
    expect(i18n.t("hi")).toBe("Hi");
  });

  it("several instances on the page → each one has the new messages", () => {
    const one = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    const two = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect([one.t("hi"), two.t("hi")]).toEqual(["New", "New"]);
  });

  it("messages that no served file has (a loader changes them) → a reload, the text stays", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "OLD" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
    expect(i18n.t("hi")).toBe("OLD");
  });

  it("another catalog of the instance is no served file → a reload", () => {
    createI18n({
      locale: "en",
      messages: { en: { hi: "Old" } },
      catalogs: { cdn: { en: { a: "Remote" } } },
    });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("one of two instances holds other messages → a reload", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    createI18n({ locale: "en", messages: { en: { hi: "Mine" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("no instance on the page → a reload", () => {
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("the saved catalog had failed to load → a reload", async () => {
    const i18n = createI18n({
      locale: "en",
      loader: () => Promise.reject(new Error("offline")),
      onError: () => {},
    });
    await i18n.ready.catch(() => {});
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("a load that ends after the save with the earlier version → the saved messages", async () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      loader: async () => ({ hi: "Alt" }),
    });
    run();
    save(
      "de:default",
      { hi: "Neu" },
      { "en:default": [{ hi: "Hi" }], "de:default": [{ hi: "Alt" }, { hi: "Neu" }] },
    );

    await i18n.setLocale("de");

    expect(i18n.t("hi")).toBe("Neu");
  });

  it("an instance created after the save with the earlier version → the saved messages", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    const late = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });

    expect(late.t("hi")).toBe("New");
  });

  it("a destroyed instance → it does not count, no reload", async () => {
    const gone = createI18n({ locale: "en", messages: { en: { hi: "Mine" } } });
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    await gone.destroy();
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(0);
    expect(i18n.t("hi")).toBe("New");
  });
});

describe("fingerprint", () => {
  it("the same messages in another order → the same", () => {
    expect(fingerprint({ a: "1", b: "2" })).toBe(fingerprint({ b: "2", a: "1" }));
  });

  it("an empty message → the same as without the key", () => {
    expect(fingerprint({ a: "1", b: "" })).toBe(fingerprint({ a: "1" }));
  });

  it("another text of the same length → another fingerprint", () => {
    expect(fingerprint({ a: "1" })).not.toBe(fingerprint({ a: "2" }));
  });
});
