/**
 * What the seam tells a binding about a namespace while a switch is pending: its target's catalog
 * may be in place while another namespace of the switch still loads, so text is on its way though
 * nothing of the namespace loads. "Neither ready nor loading" means the text is unavailable, and a
 * component shows its keys: no publish may say so before the switch decides, and the last one
 * before the instance goes quiet has to say what is true by then.
 */
import { describe, expect, it } from "vitest";
import type { I18n, I18nOptions, Plugin } from "../../src/instance";
import { available, coming, core, view } from "../../src/internal";
import { make, manualLoader } from "./helpers";

/** A plugin that switches the locale in its `setup`, as `detect()` does. */
const switchTo = (l: string): Plugin => ({ name: "switch", setup: (i) => void i.setLocale(l) });
/** A plugin whose load of a namespace nothing here reads is never answered. */
const prefetch: Plugin = { name: "prefetch", setup: (i) => void i.load("help") };

const flag = (i: I18n) => {
  const s = core(i).s();
  return available(i, s, "shop") ? "ready" : coming(i, s, "shop") ? "loading" : "unavailable";
};

/** An instance on `en`, its own fallback; `seen` is what each publish says of `shop`. */
const starting = (o: Partial<I18nOptions> = {}) => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [switchTo("fr")],
    ...o,
  });
  const seen: string[] = [];
  i18n.on(() => seen.push(flag(i18n)));
  return { l, i18n, seen, hold: () => core(i18n).h("shop") };
};

describe("a namespace with no text on screen while a switch is pending", () => {
  it("whose target catalog landed → loading until the plugin's switch lands", async () => {
    const { l, i18n, seen, hold } = starting();
    hold();
    await l.fail("en:shop");
    await l.answer("en:default");
    await l.answer("fr:shop");

    expect(flag(i18n)).toBe("loading");
    await l.answer("fr:default");

    expect(i18n.locale).toBe("fr");
    expect(flag(i18n)).toBe("ready");
    expect(seen).not.toContain("unavailable");
  });

  it("whose target catalog landed → loading until the app's switch lands", async () => {
    const { l, i18n, seen, hold } = starting({ plugins: [] });
    await l.answer("en:default");
    hold();
    await l.fail("en:shop");
    expect(flag(i18n)).toBe("unavailable");
    seen.length = 0;

    void i18n.setLocale("fr");
    await l.answer("fr:shop");

    expect(flag(i18n)).toBe("loading");
    await l.answer("fr:default");
    expect(flag(i18n)).toBe("ready");
    expect(seen).not.toContain("unavailable");
  });

  it("whose target failed too → unavailable, though the switch is still pending", async () => {
    const { l, i18n, hold } = starting();
    hold();
    await l.fail("en:shop");
    await l.fail("fr:shop");

    expect(i18n.locale).toBe("en");
    expect(flag(i18n)).toBe("unavailable");
  });

  it("when the app returns to the locale on screen → its failed load is asked again, loading meanwhile", async () => {
    const { l, i18n, seen, hold } = starting();
    hold();
    await l.fail("en:shop");

    void i18n.setLocale("en");
    expect(flag(i18n)).toBe("loading");
    await l.answer("en:shop");

    expect(flag(i18n)).toBe("ready");
    expect(seen).not.toContain("unavailable");
  });

  it("when the app overtakes the switch → loading until its own lands", async () => {
    const { l, i18n, seen, hold } = starting();
    hold();
    await l.fail("en:shop");
    await l.answer("en:default");

    void i18n.setLocale("de");
    // The abort of `fr:shop` is published before `de:shop` starts, both inside that call.
    seen.length = 0;
    expect(flag(i18n)).toBe("loading");
    await l.answer("de:shop");
    expect(flag(i18n)).toBe("loading");
    await l.answer("de:default");

    expect(flag(i18n)).toBe("ready");
    expect(seen).not.toContain("unavailable");
  });
});

describe("the end of a pending switch is published", () => {
  it("failed, another plugin's prefetch never answered → not loading any more", async () => {
    const { l, i18n, seen, hold } = starting({ plugins: [prefetch, switchTo("fr")] });
    hold();
    await l.fail("en:shop");
    await l.answer("en:default");
    await l.answer("fr:shop");
    // `default` alone was active at the switch, so its failure fails the switch.
    await l.fail("fr:default");

    expect(l.pending.has("en:help")).toBe(true);
    expect(i18n.locale).toBe("en");
    expect(seen.at(-1)).toBe("unavailable");
  });

  it("failed for the app, with nothing left to load → not loading any more", async () => {
    const { l, i18n, seen } = starting({ plugins: [], catalogs: { shop: { fr: {} } } });
    await l.answer("en:default");
    const done = i18n.setLocale("fr");
    core(i18n).h("shop");
    await l.fail("en:shop");
    expect(seen.at(-1)).toBe("loading");
    await l.fail("fr:default");

    expect(await done).toBeInstanceOf(Error);
    expect(seen.at(-1)).toBe("unavailable");
  });
});

describe("a change of the target is published", () => {
  it("to a locale whose loads all run already → loading, not unavailable", async () => {
    const { l, i18n, seen, hold } = starting({
      plugins: [],
      catalogs: { default: { fr: {} }, shop: { fr: {} } },
    });
    hold();
    await l.fail("en:shop");
    expect(seen.at(-1)).toBe("unavailable");

    // `fr` waits for its fallback's `en:default`, requested at creation.
    void i18n.setLocale("fr");

    expect(seen.at(-1)).toBe("loading");
    expect(l.requested).toEqual(["en:default", "en:shop"]);
  });

  it("back to the locale on screen once everything landed, its failure the server's → not loading any more", async () => {
    const { l, i18n, seen, hold } = starting({
      plugins: [],
      catalogs: { default: { en: {} } },
    });
    hold();
    await l.fail("en:shop");
    void i18n.setLocale("fr");
    await l.answer("fr:shop");
    let back = 0;
    i18n.on(() => {
      if (!core(i18n).s().ld.length && !back++)
        void core(i18n).L("en", { shop: { en: null }, default: { en: {} } });
    });

    await l.answer("fr:default");

    expect(back).toBeGreaterThan(0);
    expect(i18n.locale).toBe("en");
    expect(flag(i18n)).toBe("unavailable");
    expect(seen.at(-1)).toBe("unavailable");
  });
});

it("a failed switch resolves with the loader's own error, though a subscriber told of the failure retries", async () => {
  const { l, i18n } = starting({ plugins: [prefetch], catalogs: { default: { en: {} } } });
  const down = new Error("down");
  const done = i18n.setLocale("fr");
  i18n.on(() => {
    if (!l.pending.has("fr:default") && !core(i18n).t()) void i18n.load("default");
  });

  await l.fail("fr:default", down);

  expect(await done).toBe(down);
});

describe("a subscriber that always asks for the same locale", () => {
  it.each([
    ["the one on screen, a load in flight", "en", [prefetch]],
    ["the one on screen, during a plugin's switch", "en", [prefetch, switchTo("fr")]],
    ["the target of a pending switch", "fr", [prefetch, switchTo("fr")]],
  ])("%s → ends, with no endless publishing", (_n, to, plugins) => {
    const { i18n } = starting({ plugins });
    let calls = 0;
    i18n.on(() => {
      if (++calls > 50) throw new Error("endless");
      void i18n.setLocale(to);
    });

    i18n.add("en", { a: "b" });

    expect(calls).toBeLessThan(10);
    expect(i18n.locale).toBe("en");
  });
});

describe("what a pending switch does not make loading", () => {
  it("a destroyed instance → not loading", async () => {
    const { l, i18n, hold } = starting();
    hold();
    await l.fail("en:shop");
    await l.answer("fr:shop");

    i18n.destroy();

    expect(flag(i18n)).toBe("unavailable");
    expect(core(i18n).t()).toBe(false);
  });

  it("a namespace with text on screen whose target catalog landed → no busy indicator", async () => {
    const { l, i18n, hold } = starting();
    hold();
    await l.answer("en:shop");
    await l.answer("fr:shop");

    expect(l.pending.has("fr:default")).toBe(true);
    expect(coming(i18n, core(i18n).s(), "shop")).toBeFalsy();
  });

  it("a namespace handed over as `null` whose target has not been asked for → as on the server", () => {
    const { i18n } = starting({ catalogs: { default: { en: {} }, shop: { en: null } } });

    expect(flag(i18n)).toBe("unavailable");
  });

  it("a view that carries the pair as `null`, the target's catalog in place → as on the server", () => {
    const { i18n } = starting({ catalogs: { shop: { en: {}, fr: {} } } });
    const v = view(i18n, core(i18n).s(), { shop: { en: null } });

    expect(available(i18n, v, "shop")).toBe(false);
    expect(coming(i18n, v, "shop")).toBe(false);
  });

  it("a view in another locale with no text, the published locale's catalog in place → as on the server", () => {
    const { i18n } = starting({
      plugins: [],
      fallbackLocale: undefined,
      catalogs: { default: { en: {} }, shop: { en: {} } },
    });
    const v = view(i18n, core(i18n).s(), { shop: { de: null } }, "de");

    expect(coming(i18n, v, "shop")).toBe(false);
  });
});

describe("a hydration (the options carry a `handover()`) while a plugin's switch loads", () => {
  /** The browser's start from a payload: `shop` in `en` as given, the switch loads it from the start. */
  const hydrating = (shop: object | null, o: Partial<I18nOptions> = {}) =>
    starting({
      serverNow: 1,
      namespaces: ["default", "shop"],
      catalogs: { default: { en: {} }, shop: { en: shop } } as I18nOptions["catalogs"],
      ...o,
    });
  const busy = (i: I18n) => coming(i, core(i).s(), "shop");

  it("text on screen → not fetching until the first component mounts, then until the switch lands", async () => {
    const { l, i18n, hold } = hydrating({ title: "Store" });
    const first = busy(i18n);
    hold();
    const mounted = busy(i18n);
    await l.answer("fr:shop");
    await l.answer("fr:default");

    expect([first, mounted, busy(i18n)]).toEqual([false, true, false]);
  });

  it("`null` → unavailable until the first component mounts; the mount publishes the change, once", () => {
    const { i18n, seen, hold } = hydrating(null);
    const first = flag(i18n);
    hold();
    hold();

    expect(first).toBe("unavailable");
    expect(seen).toEqual(["loading"]);
  });

  it("`null` for the fallback locale the switch goes to → unavailable, though it is asked for again", () => {
    const { i18n, l } = hydrating(null, {
      fallbackLocale: "fr",
      catalogs: { default: { en: {} }, shop: { en: null, fr: null } },
    });

    expect(l.requested).toContain("fr:shop");
    expect(flag(i18n)).toBe("unavailable");
  });

  it("a namespace the payload does not have → loading, as on the server", () => {
    const { i18n } = hydrating(null, { catalogs: { default: { en: {} } } });

    expect(flag(i18n)).toBe("loading");
  });

  it("nothing loads → the first mount publishes nothing", () => {
    const { seen, hold } = hydrating({}, { plugins: [] });
    hold();

    expect(seen).toEqual([]);
  });

  it("the first mount starts the load of a namespace the payload does not have → one publish", () => {
    const { l, seen, hold } = hydrating(null, {
      plugins: [],
      namespaces: ["default"],
      catalogs: { default: { en: {} } },
    });
    hold();

    expect(l.requested).toEqual(["en:shop"]);
    expect(seen).toEqual(["loading"]);
  });

  it("nothing ever holds (a store in an app of `t()` alone) → the switch in flight is fetching there", async () => {
    const { l, i18n } = hydrating(null);
    const fetching = () => core(i18n).w(core(i18n).s(), "shop", 1);
    const pending = fetching();
    await l.answer("fr:shop");

    expect([pending, fetching()]).toEqual([true, false]);
  });

  it("the app's `load()` of a pinned namespace before the mount → still the server's flags", async () => {
    const { i18n } = hydrating(null);
    await i18n.load("default");

    expect(flag(i18n)).toBe("unavailable");
  });

  it("a payload made with `now: 0` is a handover too", () => {
    expect(flag(hydrating(null, { serverNow: 0 }).i18n)).toBe("unavailable");
  });

  it("no handover: a browser render → loading from the start", () => {
    const { i18n } = hydrating(null, { serverNow: undefined });

    expect(flag(i18n)).toBe("loading");
  });
});

it("a namespace handed over as `null`, retried in vain → loading while a later switch brings its text", async () => {
  const { l, i18n, hold } = starting({
    plugins: [],
    serverNow: 1,
    catalogs: { default: { en: {} }, shop: { en: null, fr: {} } },
  });
  hold();
  void i18n.load("shop");
  await l.fail("en:shop");
  const before = flag(i18n);
  void i18n.setLocale("fr");

  expect([before, flag(i18n)]).toEqual(["unavailable", "loading"]);
});
