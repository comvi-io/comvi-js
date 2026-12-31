// @vitest-environment happy-dom
/**
 * `window.__COMVI_DEV__`: where the script of a Vite dev server finds the instances of a page to
 * put a saved catalog in place. Development builds in a browser only.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../src/instance";

interface Entry {
  v: number;
  i: unknown;
  s(): { c: Record<string, Record<string, { m: object }>>; b: string[] };
}
const page = window as { __COMVI_DEV__?: Set<Entry> };

describe("the development registry", () => {
  afterEach(() => delete page.__COMVI_DEV__);

  it("an instance in a browser → listed with its catalogs", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

    const [entry] = page.__COMVI_DEV__!;

    expect(entry!.i).toBe(i18n);
    expect(entry!.s().c.default!.en!.m).toEqual({ hi: "Hi" });
  });

  it("a catalog that failed to load → listed among the failed ones", async () => {
    const i18n = createI18n({
      locale: "en",
      loader: () => Promise.reject(new Error("offline")),
      onError: () => {},
    });
    await i18n.ready.catch(() => {});

    const [entry] = page.__COMVI_DEV__!;

    expect(entry!.s().b).toEqual(["en\0default"]);
  });

  it("destroy() → no longer listed", async () => {
    const i18n = createI18n({ locale: "en", messages: { en: {} } });

    await i18n.destroy();

    expect(page.__COMVI_DEV__!.size).toBe(0);
  });

  it("without a window (a server) → an instance that works", () => {
    vi.stubGlobal("window", undefined);

    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

    expect(i18n.t("hi")).toBe("Hi");
  });
});
