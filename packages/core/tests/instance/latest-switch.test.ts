/**
 * `Core.z` (the binding seam): the promise of the LATEST `setLocale()` call. A caller whose own
 * call a newer one overtook awaits it to read the locale the last call leaves on screen:
 * `@comvi/nuxt`'s route middleware, when the app calls `setLocale()` while a navigation's switch
 * waits. `i18n.ready` cannot stand in for it: once the last load has left the set of flights it
 * is the resolved promise, before the switch that waited for that load has published.
 */
import { describe, expect, it } from "vitest";
import { core } from "../../src/internal";
import { flush, make, manualLoader } from "./helpers";

/** What an overtaken caller does: its own call first, then the latest call until none is newer. */
async function follow(i18n: Parameters<typeof core>[0], own: Promise<unknown>) {
  await own;
  for (let last: unknown; last !== (last = core(i18n).z);) await last;
}

describe("Core.z: the latest setLocale() call", () => {
  it("is one resolved promise before the first call", async () => {
    const { i18n } = make({ locale: "en", messages: { en: {} } });
    const first = core(i18n).z;
    expect(core(i18n).z).toBe(first);
    await expect(first).resolves.toBeUndefined();
  });

  it("is the promise the latest call returned", async () => {
    const l = manualLoader({ "de:default": { a: "A" } });
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const fr = i18n.setLocale("fr");
    expect(core(i18n).z).toBe(fr);
    const de = i18n.setLocale("de");
    expect(core(i18n).z).toBe(de);
    await l.answer("de:default");
    await de;
    expect(i18n.locale).toBe("de");
  });

  it("an overtaken call resolves while the newer one loads; the latest call's promise settles with the switch made", async () => {
    const l = manualLoader({ "de:default": { a: "A" } });
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const fr = i18n.setLocale("fr");
    await flush();
    void i18n.setLocale("de");
    // The overtaken call is over, and nothing has switched yet.
    await expect(fr).resolves.toBeUndefined();
    expect(i18n.locale).toBe("en");
    const followed = follow(i18n, fr).then(() => i18n.locale);
    await l.answer("de:default");
    await expect(followed).resolves.toBe("de");
  });

  // No task between the two calls and the answers: only promise jobs order the overtaken call's
  // end, the last load's end and the newer call's publish. A wait on `i18n.ready` instead (until
  // it is the same object) reads the OLD locale at 3 hops: the load has left the flights, and the
  // switch that waited for it has not published yet.
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16])(
    "a loader that answers after %i promise jobs: the overtaken caller reads the last call's locale",
    async (hops) => {
      const { i18n } = make({
        locale: "en",
        messages: { en: {} },
        loader: (locale, _ns, signal) =>
          new Promise((y, n) => {
            signal.addEventListener("abort", () => n(new Error("aborted")));
            void (async () => {
              for (let i = 0; i < hops; i++) await Promise.resolve();
              y({ a: locale });
            })();
          }),
      });
      const fr = i18n.setLocale("fr");
      void i18n.setLocale("de");
      await follow(i18n, fr);
      expect(i18n.locale).toBe("de");
    },
  );

  it("the latest call failed: its promise settles and the locale on screen stays", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const fr = i18n.setLocale("fr");
    await flush();
    const de = i18n.setLocale("de");
    const followed = follow(i18n, fr).then(() => i18n.locale);
    await l.fail("de:default");
    await expect(de).resolves.toBeInstanceOf(Error);
    await expect(followed).resolves.toBe("en");
  });

  it("a call made inside another call (a subscriber of its publish) is the latest", async () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: {}, de: {}, fr: {} },
    });
    let inner: Promise<unknown> | undefined;
    const off = i18n.on(() => {
      if (i18n.locale === "de" && !inner) inner = i18n.setLocale("fr");
    });
    const outer = i18n.setLocale("de");
    off();
    expect(inner).toBeDefined();
    expect(core(i18n).z).toBe(inner);
    expect(core(i18n).z).not.toBe(outer);
    await follow(i18n, outer);
    expect(i18n.locale).toBe("fr");
  });

  it("an invalid tag and a destroyed instance are no call: the latest one stays", async () => {
    const { i18n } = make({ locale: "en", messages: { en: {}, de: {} } });
    const de = i18n.setLocale("de");
    await de;
    await i18n.setLocale("not a tag");
    expect(core(i18n).z).toBe(de);
    i18n.destroy();
    await i18n.setLocale("en");
    expect(core(i18n).z).toBe(de);
  });

  it("a handover's switch (`Core.L`) is a call too", async () => {
    const { i18n } = make({ locale: "en", messages: { en: {}, de: {} } });
    const de = core(i18n).L("de");
    expect(core(i18n).z).toBe(de);
    await de;
    expect(i18n.locale).toBe("de");
  });
});
