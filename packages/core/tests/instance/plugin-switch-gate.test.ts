/**
 * `core(i18n).g`, the mark a binding's first-paint gate reads, here as the gate does (set or not:
 * its value also tells a hold whether the switch has decided): `1` while a switch a plugin's
 * `setup` started still has loads in flight from the creation, `0` once they settle — landed,
 * failed, aborted, or the instance destroyed.
 */
import { describe, expect, it } from "vitest";
import { createI18n, type I18n, type I18nOptions, type Plugin } from "../../src/instance";
import { core } from "../../src/internal";
import { flush, manualLoader } from "./helpers";

/** A plugin that switches the locale in its `setup`, as `detect()` does. */
const switchTo = (l: string): Plugin => ({ name: "switch", setup: (i) => void i.setLocale(l) });

/** The mark as a gate reads it. */
const mark = (i: I18n) => +!!core(i).g;

/** An instance on `en` (its own fallback) and every publish as `locale:mark`. */
const watched = (o: Partial<I18nOptions>) => {
  const i18n = createI18n({ locale: "en", fallbackLocale: "en", ...o } as I18nOptions);
  const seen: string[] = [];
  i18n.on(() => seen.push(`${i18n.locale}:${mark(i18n)}`));
  return { i18n, seen, g: () => mark(i18n) };
};

describe("the plugin-switch mark of the binding seam", () => {
  it("destroy() before the loads settle clears it and publishes nothing", async () => {
    const l = manualLoader();
    const i18n = createI18n({
      locale: "en",
      fallbackLocale: "en",
      loader: l.load,
      plugins: [switchTo("uk")],
    });
    let calls = 0;
    i18n.on(() => calls++);
    expect(mark(i18n)).toBe(1);
    i18n.destroy();
    const rev = i18n.rev();
    await flush();
    expect(core(i18n).g).toBe(0);
    expect(calls).toBe(0);
    expect(i18n.rev()).toBe(rev);
  });

  it("is set while the switch loads and cleared by exactly one publish after the switch's own", async () => {
    const l = manualLoader({ "en:default": { hi: "Hello" }, "uk:default": { hi: "Привіт" } });
    const { seen, g } = watched({ loader: l.load, plugins: [switchTo("uk")] });
    expect(g()).toBe(1);
    await l.answer("en:default");
    expect(g()).toBe(1);
    expect(seen).toEqual(["en:1"]);
    await l.answer("uk:default");
    expect(g()).toBe(0);
    // The landing, the switch, then the one publish that clears the mark.
    expect(seen).toEqual(["en:1", "en:1", "uk:1", "uk:0"]);
  });

  it("is cleared by one publish after a total failure of the target: the locale stays", async () => {
    const l = manualLoader({ "en:default": { hi: "Hello" } });
    const { i18n, seen, g } = watched({
      loader: l.load,
      plugins: [switchTo("uk")],
      onError: () => {},
    });
    await l.answer("en:default");
    await l.fail("uk:default");
    expect(g()).toBe(0);
    expect(i18n.locale).toBe("en");
    expect(seen).toEqual(["en:1", "en:1", "en:0"]);
  });

  it("is cleared once the plugin's loads settle when the app's setLocale() overtakes the switch, not after the app's own loads", async () => {
    const l = manualLoader({ "en:default": { hi: "Hello" }, "de:default": { hi: "Hallo" } });
    const { i18n, seen, g } = watched({ loader: l.load, plugins: [switchTo("uk")] });
    const de = i18n.setLocale("de");
    expect(l.signals.get("uk:default")!.aborted).toBe(true);
    await l.answer("en:default");
    expect(g()).toBe(0);
    expect(i18n.locale).toBe("en");
    expect(l.pending.has("de:default")).toBe(true);
    // Publishes while marked, then the one that clears the mark, before the app's loads end.
    expect(seen).toEqual(["en:1", "en:1", "en:1", "en:0"]);
    await l.answer("de:default");
    await expect(de).resolves.toBeUndefined();
    expect(i18n.locale).toBe("de");
    expect(g()).toBe(0);
    // The app's landing and switch: the mark stays cleared.
    expect(seen.slice(4)).toEqual(["en:0", "de:0"]);
  });

  it.each([
    ["no plugin", []],
    ["a plugin that does not switch", [{ name: "noop", setup: () => {} }]],
  ] as const)("is never set with %s: the publishes are those of the loads", async (_n, plugins) => {
    const l = manualLoader({ "en:default": { hi: "Hello" } });
    const { seen, g } = watched({ loader: l.load, plugins: [...plugins] });
    expect(g()).toBe(0);
    await l.answer("en:default");
    expect(g()).toBe(0);
    expect(seen).toEqual(["en:0"]);
  });

  it.each([
    ["without a loader", {}],
    ["with the target inline", { loader: manualLoader().load }],
  ])("is never set for a switch that decides at once (%s)", async (_n, o) => {
    const { i18n, seen, g } = watched({
      ...o,
      messages: { en: { hi: "Hello" }, uk: { hi: "Привіт" } },
      plugins: [switchTo("uk")],
    });
    expect(i18n.locale).toBe("uk");
    expect(g()).toBe(0);
    await flush();
    expect(g()).toBe(0);
    expect(seen).toEqual([]);
  });
});
