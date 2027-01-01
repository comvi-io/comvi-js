// @vitest-environment happy-dom
/**
 * `window.__COMVI_DEV__`: where the script of a Vite dev server finds the instances of a page to
 * put a saved catalog in place. Development builds in a browser only.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../src/instance";

interface Entry {
  v: number;
  i: unknown;
  s(): { c: Record<string, Record<string, { m: object }>>; b: string[] };
}
const page = window as { __COMVI_DEV__?: Set<WeakRef<Entry>> };
const entry = () => [...page.__COMVI_DEV__!][0]!.deref()!;

setFlagsFromString("--expose-gc");
const collect = runInNewContext("gc") as () => void;

describe("the development registry", () => {
  afterEach(() => delete page.__COMVI_DEV__);

  it("an instance in a browser → listed with its catalogs", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

    expect(entry().i).toBe(i18n);
    expect(entry().s().c.default!.en!.m).toEqual({ hi: "Hi" });
  });

  it("a catalog that failed to load → listed among the failed ones", async () => {
    const i18n = createI18n({
      locale: "en",
      loader: () => Promise.reject(new Error("offline")),
      onError: () => {},
    });
    await i18n.ready.catch(() => {});

    expect(entry().s().b).toEqual(["en\0default"]);
  });

  it("destroy() → no longer listed", async () => {
    const i18n = createI18n({ locale: "en", messages: { en: {} } });

    await i18n.destroy();

    expect(page.__COMVI_DEV__!.size).toBe(0);
  });

  it("an instance the app let go of → collected: the list does not hold it", async () => {
    (() => void createI18n({ locale: "en", messages: { en: { hi: "Hi" } } }))();

    await vi.waitFor(async () => {
      await new Promise(setImmediate);
      collect();
      expect(entry()).toBeUndefined();
    });
  });

  it("the next instance → the references of collected ones are gone from the list", async () => {
    (() => void createI18n({ locale: "en" }))();
    await vi.waitFor(async () => {
      await new Promise(setImmediate);
      collect();
      expect(entry()).toBeUndefined();
    });

    const i18n = createI18n({ locale: "en" });

    expect([...page.__COMVI_DEV__!].map((ref) => ref.deref()?.i)).toEqual([i18n]);
  });

  it("a browser without WeakRef → not listed, an instance that works", () => {
    vi.stubGlobal("WeakRef", undefined);

    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

    expect(i18n.t("hi")).toBe("Hi");
    expect("__COMVI_DEV__" in page).toBe(false);
  });

  it("an instance the app holds → still listed after a collection", async () => {
    const i18n = createI18n({ locale: "en" });
    await new Promise(setImmediate);

    collect();

    expect(entry()?.i).toBe(i18n);
  });

  it("a window without a document → not listed", () => {
    vi.stubGlobal("document", undefined);

    createI18n({ locale: "en" });

    expect("__COMVI_DEV__" in page).toBe(false);
  });

  it("without a window (a server) → an instance that works", () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);

    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

    expect(i18n.t("hi")).toBe("Hi");
  });
});
