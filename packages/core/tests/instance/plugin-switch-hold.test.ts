/**
 * A consumer that holds its namespace while the switch a plugin's `setup` started (`detect()`) is
 * still loading: nothing is on screen yet, so the hold loads for the locale the instance is going
 * to, never for the `locale` option it is leaving. The option's catalogs load only when that switch
 * fails, or when they are the fallback.
 */
import { describe, expect, it } from "vitest";
import type { I18nOptions, Plugin } from "../../src/instance";
import { core } from "../../src/internal";
import { flush, make, manualLoader } from "./helpers";

/** A plugin that switches the locale in its `setup`, as `detect()` does. */
const switchTo = (l: string): Plugin => ({ name: "switch", setup: (i) => void i.setLocale(l) });

/** An instance on `en` that a plugin is switching to `uk`; every request waits for the test. */
const starting = (o: Partial<I18nOptions> = {}) => {
  const l = manualLoader();
  const { i18n } = make({ locale: "en", loader: l.load, plugins: [switchTo("uk")], ...o });
  return { l, i18n, hold: (ns: string) => core(i18n).h(ns) };
};

describe("a hold while a plugin's switch is loading", () => {
  it("of a namespace the switch already loads → no request for the `locale` option", async () => {
    const { l, i18n, hold } = starting();

    hold("default");
    await l.answer("uk:default");

    expect(i18n.locale).toBe("uk");
    expect(l.requested).toEqual(["uk:default"]);
  });

  it("of another namespace → loads it once, for the switch's target", async () => {
    const { l, i18n, hold } = starting();

    hold("shop");
    await l.answer("uk:default");
    await l.answer("uk:shop");

    expect(i18n.locale).toBe("uk");
    expect(l.requested).toEqual(["uk:default", "uk:shop"]);
  });

  it("whose target then fails → every held namespace loads for the `locale` option", async () => {
    const { l, i18n, hold } = starting();

    hold("shop");
    await l.fail("uk:shop");
    await l.fail("uk:default");

    expect(i18n.locale).toBe("en");
    expect(l.requested).toEqual(["uk:default", "uk:shop", "en:default", "en:shop"]);
  });

  it("whose target then fails with that hold's load still running → the load is aborted, `ready` settles", async () => {
    const { l, i18n, hold } = starting();

    hold("shop");
    await l.fail("uk:default");
    await l.answer("en:default");
    await l.answer("en:shop");
    let ready = false;
    void i18n.ready.then(() => (ready = true));
    await flush();

    expect(l.signals.get("uk:shop")!.aborted).toBe(true);
    expect(core(i18n).s().ld).toEqual([]);
    expect(ready).toBe(true);
  });

  it("made in the publish of the failed switch's recovery → loads for the `locale` option", async () => {
    const { l, i18n, hold } = starting();
    let held = 0;
    i18n.on(() => {
      if (l.requested.includes("en:default") && !held++) hold("shop");
    });

    await l.fail("uk:default");

    expect(held).toBeGreaterThan(0);
    expect(l.requested).toEqual(["uk:default", "en:default", "en:shop"]);
  });

  it("with a fallback locale → that locale's catalog loads too, once", async () => {
    const { l, i18n, hold } = starting({ fallbackLocale: "en" });

    hold("default");
    await l.answer("en:default");
    await l.answer("uk:default");

    expect(i18n.locale).toBe("uk");
    expect(l.requested).toEqual(["uk:default", "en:default"]);
  });

  it("after the app's setLocale() overtook the switch → loads for the app's locale", async () => {
    const { l, i18n, hold } = starting();

    void i18n.setLocale("de");
    hold("shop");
    await l.answer("de:shop");
    await l.answer("de:default");

    expect(i18n.locale).toBe("de");
    expect(l.requested).toEqual(["uk:default", "de:default", "de:shop"]);
  });

  it("after the app's setLocale() chose the `locale` option → loads for that locale", async () => {
    const { l, i18n, hold } = starting();

    void i18n.setLocale("en");
    hold("shop");
    await l.answer("en:shop");
    await l.answer("en:default");

    expect(i18n.locale).toBe("en");
    expect(l.requested).toEqual(["uk:default", "en:default", "en:shop"]);
  });
});

describe("a hold while a later switch of the app is loading", () => {
  it("loads for the locale on screen first, then for the target", async () => {
    const { l, i18n, hold } = starting();
    await l.answer("uk:default");
    await flush();

    void i18n.setLocale("de");
    hold("shop");
    await l.answer("uk:shop");
    await l.answer("de:default");

    expect(i18n.locale).toBe("de");
    expect(l.requested).toEqual(["uk:default", "de:default", "uk:shop", "de:shop"]);
  });
});
