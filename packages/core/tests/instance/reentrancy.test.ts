/**
 * Lot 4d re-entrancy (`docs/design/reentrancy.md`): a subscriber may call
 * `setLocale()`, the last call wins and no order of notifications is promised; these tests read
 * the final state. A flight is registered before its loader runs, detached before its abort
 * listeners, and only the same flight removes itself; `destroy()` follows the same rules.
 */
import { describe, expect, it } from "vitest";
import type { Catalog } from "../../src/compile/cache";
import { acquire, available, coming, state } from "../../src/internal";
import type { I18n } from "../../src/instance";
import { flush, make, manualLoader } from "./helpers";

const rl = (i18n: I18n, ns = "default") => [
  available(i18n, state(i18n), ns),
  coming(i18n, state(i18n), ns),
];

/** Whether `p` settled (it is watched from now on; read it after a flush). */
const watch = (p: Promise<unknown>) => {
  const w = { settled: false };
  const on = () => void (w.settled = true);
  p.then(on, on);
  return w;
};

describe("setLocale() from a subscriber, and the flights (lot 4d)", () => {
  it("C · a failure's recovery publishes and a subscriber switches: the stale call resolves, the newer one applies", async () => {
    const m = manualLoader();
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: {}, fr: {} }, account: { fr: {} } },
      loader: m.load,
    });
    acquire(i18n, "account");
    let fr: Promise<Error | undefined> | undefined;
    i18n.on(() => {
      if (!fr && m.requested.filter((k) => k == "en:account").length == 2)
        fr = i18n.setLocale("fr");
    });
    const de = i18n.setLocale("de");
    await m.fail("de:default");
    await m.fail("de:account");
    expect(fr).toBeDefined();
    await expect(de).resolves.toBeUndefined();
    await fr;
    expect(i18n.locale).toBe("fr");
    // The recovery's load of the locale left behind went with the switch.
    expect(m.signals.get("en:account")!.aborted).toBe(true);
    expect(state(i18n).ld).toEqual([]);
  });

  it("a failure with recovery and no newer call still resolves with the failure (the ordinary path)", async () => {
    const m = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: m.load });
    const de = i18n.setLocale("de");
    await m.fail("de:default", new Error("404 de"));
    await expect(de).resolves.toMatchObject({ message: expect.stringContaining("404 de") });
    expect(i18n.locale).toBe("en");
  });

  it("a subscriber's two switches: the last call wins, every promise settles", async () => {
    const m = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {}, de: {}, it: {} }, loader: m.load });
    let fr: Promise<Error | undefined> | undefined;
    let it_: Promise<Error | undefined> | undefined;
    i18n.on(() => {
      if (!fr && i18n.locale == "de") {
        fr = i18n.setLocale("fr");
        it_ = i18n.setLocale("it");
      }
    });
    await i18n.setLocale("de");
    await expect(fr).resolves.toBeUndefined();
    await expect(it_).resolves.toBeUndefined();
    expect(i18n.locale).toBe("it");
    expect(state(i18n).ld).toEqual([]);
  });
  it("a subscriber's switch from a landing's publish: the last call wins, the landed catalog stays", async () => {
    const m = manualLoader();
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: {}, fr: {} } },
      namespaces: ["default"],
      loader: m.load,
    });
    let fr: Promise<Error | undefined> | undefined;
    i18n.on(() => {
      if (!fr && m.signals.has("en:shop") && !state(i18n).ld.length) fr = i18n.setLocale("fr");
    });
    const p = i18n.load("shop");
    await m.answer("en:shop", { s: "S" });
    await p;
    await fr;
    expect(i18n.locale).toBe("fr");
    expect(i18n.has("s", { ns: "shop", locale: "en" })).toBe(true);
    expect(state(i18n).ld).toEqual([]);
  });

  it("an abort listener finds the flight gone from the accounting, the published state and ready", async () => {
    const m = manualLoader();
    const seen: { ld: readonly string[]; pending: boolean }[] = [];
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: {}, de: {} } },
      loader: (l, n, s) => {
        s.addEventListener("abort", () => {
          const ready = watch(i18n.ready);
          seen.push({ ld: state(i18n).ld, pending: !ready.settled });
          settled.push(ready);
        });
        return m.load(l, n, s);
      },
    });
    const settled: { settled: boolean }[] = [];
    const p = i18n.load("account");
    await i18n.setLocale("de");
    expect(seen.map((x) => x.ld)).toEqual([[]]);
    await flush();
    // `ready` read in the listener is the resolved one: nothing is left in flight.
    expect(settled[0]!.settled).toBe(true);
    await p;
  });

  it("the abort settles the wait though the loader ignores its signal; a late landing changes nothing", async () => {
    const m = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {}, fr: {} }, loader: m.load });
    const de = i18n.setLocale("de");
    await i18n.setLocale("fr");
    await expect(de).resolves.toBeUndefined();
    await m.answer("de:default", { late: "L" });
    expect(i18n.has("late", { locale: "de" })).toBe(false);
    expect(state(i18n).ld).toEqual([]);
    expect(i18n.locale).toBe("fr");
  });

  it("destroy() from a subscriber: every promise settles, nothing is left in flight or starts after it", async () => {
    const m = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {}, de: {} }, loader: m.load });
    let fr: Promise<Error | undefined> | undefined;
    let ld: Promise<Error | undefined> | undefined;
    let asked = -1;
    i18n.on(() => {
      if (!fr && i18n.locale == "de") {
        fr = i18n.setLocale("fr");
        ld = i18n.load("shop");
        i18n.destroy();
        asked = m.requested.length;
      }
    });
    await i18n.setLocale("de");
    await expect(fr).resolves.toBeUndefined();
    await expect(ld).resolves.toBeUndefined();
    expect(m.requested).toHaveLength(asked);
    expect([...m.signals.values()].every((x) => x.aborted)).toBe(true);
    expect(state(i18n).ld).toEqual([]);
    expect(i18n.locale).toBe("de");
  });

  it("destroy() from a loader during setLocale(): no further loader call, the switch settles though the loader ignores its signal", async () => {
    const m = manualLoader();
    const { i18n } = make({
      locale: "en",
      namespaces: ["a", "b"],
      catalogs: { a: { en: {} }, b: { en: {} } },
      loader: (l, n, s) => {
        if (l == "de" && n == "a") i18n.destroy();
        return m.load(l, n, s);
      },
    });
    const de = watch(i18n.setLocale("de"));
    await flush();
    expect(m.requested).toEqual(["de:a"]);
    expect(m.signals.get("de:a")!.aborted).toBe(true);
    expect(de.settled).toBe(true);
    expect(state(i18n).ld).toEqual([]);
    expect(i18n.locale).toBe("en");
  });

  it("destroy() from a loader during load() with a fallback chain: no further loader call, no publish, the load settles", async () => {
    const m = manualLoader();
    let rev = -1;
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "de",
      messages: { en: {}, de: {} },
      loader: (l, n, s) => {
        if (l == "en" && n == "shop") {
          i18n.destroy();
          rev = i18n.rev();
        }
        return m.load(l, n, s);
      },
    });
    const p = watch(i18n.load("shop"));
    await flush();
    expect(m.requested).toEqual(["en:shop"]);
    expect(p.settled).toBe(true);
    expect(i18n.rev()).toBe(rev);
    expect(state(i18n).ld).toEqual([]);
  });

  it("destroy() detaches every flight before abort listeners: they see no flight in the state or ready, and none is left", async () => {
    const m = manualLoader();
    const views: (readonly string[])[] = [];
    const ready: { settled: boolean }[] = [];
    const { i18n } = make({
      locale: "en",
      messages: { en: {} },
      loader: (l, n, s) => {
        s.addEventListener("abort", () => {
          views.push(state(i18n).ld);
          ready.push(watch(i18n.ready));
        });
        return m.load(l, n, s);
      },
    });
    void i18n.load("a");
    void i18n.load("b");
    expect(state(i18n).ld).toHaveLength(2);
    i18n.destroy();
    expect(views).toEqual([[], []]);
    expect(state(i18n).ld).toEqual([]);
    await flush();
    expect(ready.map((r) => r.settled)).toEqual([true, true]);
  });

  it("destroy() with nothing in flight publishes nothing", () => {
    const { i18n } = make({ locale: "en", messages: { en: {} } });
    const rev = i18n.rev();
    i18n.destroy();
    expect(i18n.rev()).toBe(rev);
  });

  it("destroy() from an abort listener: the stale switch settles and nothing more loads", async () => {
    const m = manualLoader();
    const { i18n } = make({
      locale: "en",
      messages: { en: {} },
      loader: (l, n, s) => {
        s.addEventListener("abort", () => i18n.destroy());
        return m.load(l, n, s);
      },
    });
    void i18n.load("shop");
    await expect(i18n.setLocale("de")).resolves.toBeUndefined();
    expect(m.requested).toEqual(["en:shop"]);
    expect(i18n.locale).toBe("en");
  });
  it("a failed flight's cleanup leaves the newer request of the same key: onError switches away and back", async () => {
    const m = manualLoader();
    let fr: Promise<Error | undefined> | undefined;
    let back: Promise<Error | undefined> | undefined;
    const i18n: I18n = make({
      locale: "en",
      messages: { en: {}, fr: {} },
      loader: m.load,
      onError: (e) => {
        if (e.code == "load_failed" && !back) {
          fr = i18n.setLocale("fr");
          back = i18n.setLocale("de");
        }
      },
    }).i18n;
    const de = i18n.setLocale("de");
    await m.fail("de:default");
    await expect(de).resolves.toBeUndefined();
    await fr;
    expect(m.requested).toEqual(["de:default", "de:default"]);
    expect(state(i18n).ld).toHaveLength(1);
    await m.answer("de:default");
    await back;
    expect(i18n.locale).toBe("de");
    expect(state(i18n).ld).toEqual([]);
  });
  it("a stale prune leaves the rest to the newer switch: a flight in the newer chain goes on", async () => {
    const m = manualLoader();
    let fr: Promise<Error | undefined> | undefined;
    const { i18n } = make({
      locale: "en",
      fallbackLocale: { fr: ["en"] },
      messages: { en: {}, fr: {} },
      loader: m.load,
    });
    i18n.on(() => {
      if (!fr && m.signals.get("en:a")?.aborted) fr = i18n.setLocale("fr");
    });
    void i18n.load("a");
    void i18n.load("b");
    void i18n.setLocale("de");
    // de's prune aborted en:a; a subscriber switched to fr, whose chain keeps en:b.
    expect(m.signals.get("en:a")!.aborted).toBe(true);
    expect(m.signals.get("en:b")!.aborted).toBe(false);
    await fr;
    expect(i18n.locale).toBe("fr");
    await m.answer("en:b");
    expect(state(i18n).ld).toEqual([]);
  });
});

/**
 * A synchronous `setLocale()` from a loader or an abort listener is outside the contract (the
 * loader only fetches a catalog). These record what holds today, with one namespace, and are
 * not a promise: registration before the loader and flight identity are what they exercise.
 */
describe("outside the contract, not a promise: setLocale() from a loader or an abort listener", () => {
  it("A · an abort listener and a cleanup notification re-enter: the replacement flight of the same key survives", async () => {
    const m = manualLoader();
    const signals: AbortSignal[] = [];
    let fr: Promise<Error | undefined> | undefined;
    let en: Promise<Error | undefined> | undefined;
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: {}, fr: {} }, account: { fr: {} } },
      loader: (l, n, s) => {
        if (l == "en" && n == "account") {
          signals.push(s);
          if (signals.length == 1)
            s.addEventListener("abort", () => void (fr = i18n.setLocale("fr")));
        }
        return m.load(l, n, s);
      },
    });
    acquire(i18n, "account");
    i18n.on(() => {
      if (!en && signals[0]?.aborted) en = i18n.setLocale("en");
    });
    const de = watch(i18n.setLocale("de"));
    await flush();
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    // The replacement is published and `ready` waits for it.
    expect(state(i18n).ld).toHaveLength(1);
    const ready = watch(i18n.ready);
    const latest = watch(en!);
    await flush();
    expect(ready.settled).toBe(false);
    expect(latest.settled).toBe(false);
    await m.answer("en:account", { title: "Account" });
    await flush();
    expect(ready.settled).toBe(true);
    expect(latest.settled).toBe(true);
    expect(de.settled).toBe(true);
    await fr;
    expect(i18n.locale).toBe("en");
    expect(rl(i18n, "account")).toEqual([true, false]);
    expect(state(i18n).ld).toEqual([]);
  });

  it("B · a loader calls setLocale() synchronously: the flight it was started for is registered, aborted and forgotten", async () => {
    const m = manualLoader();
    let fr: Promise<Error | undefined> | undefined;
    const { i18n } = make({
      locale: "en",
      messages: { en: {}, fr: {} },
      loader: (l, n, s) => {
        if (l == "de") fr = i18n.setLocale("fr");
        return m.load(l, n, s);
      },
    });
    const de = watch(i18n.setLocale("de"));
    // Nothing to load for fr: applied before the outer call returned.
    expect(i18n.locale).toBe("fr");
    expect(m.signals.get("de:default")!.aborted).toBe(true);
    expect(state(i18n).ld).toEqual([]);
    expect(rl(i18n)).toEqual([true, false]);
    const ready = watch(i18n.ready);
    const newer = watch(fr!);
    await flush();
    expect(ready.settled).toBe(true);
    expect(de.settled).toBe(true);
    expect(newer.settled).toBe(true);
  });

  it("a loader re-enters through load(): the switch wins, load()'s flight is aborted, the promises settle", async () => {
    const m = manualLoader();
    let fr: Promise<Error | undefined> | undefined;
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: {}, fr: {} }, account: { fr: {} } },
      loader: (l, n, s) => {
        if (l == "en") fr = i18n.setLocale("fr");
        return m.load(l, n, s);
      },
    });
    const p = watch(i18n.load("account"));
    expect(i18n.locale).toBe("fr");
    expect(m.signals.get("en:account")!.aborted).toBe(true);
    expect(state(i18n).ld).toEqual([]);
    expect(rl(i18n, "account")).toEqual([true, false]);
    await flush();
    expect(p.settled).toBe(true);
    await fr;
  });

  it("a loader's setLocale() through a hold ends on the new locale", async () => {
    const m = manualLoader();
    let fr: Promise<Error | undefined> | undefined;
    const { i18n } = make({
      locale: "en",
      messages: { en: {}, fr: {} },
      loader: (l, n, s) => {
        if (l == "en") fr = i18n.setLocale("fr");
        return m.load(l, n, s);
      },
    });
    acquire(i18n, "shop");
    await m.answer("fr:shop", { s: "S-fr" } as Catalog);
    await fr;
    expect(i18n.locale).toBe("fr");
    expect(rl(i18n, "shop")).toEqual([true, false]);
    expect(i18n.t("s", { ns: "shop" })).toBe("S-fr");
    expect(state(i18n).ld).toEqual([]);
  });
});

describe("load(ns) from onError", () => {
  it("a retry of the same pair from onError asks the loader again; the caller already waiting keeps the failure", async () => {
    let calls = 0;
    let retry: Promise<Error | undefined> | undefined;
    const boom = Error("temporary");
    const i18n = make({
      locale: "en",
      namespaces: [],
      loader: async () => {
        if (++calls == 1) throw boom;
        return { total: "Total" };
      },
      onError: (e) => {
        if (e.code == "load_failed" && !retry) retry = i18n.load("cart");
      },
    }).i18n;
    const first = await i18n.load("cart");
    expect(first).toBe(boom);
    expect(await retry).toBeUndefined();
    expect(calls).toBe(2);
    expect(i18n.ns("cart")("total")).toBe("Total");
  });

  it("a retry from onError that fails again resolves with its own failure", async () => {
    let calls = 0;
    let retry: Promise<Error | undefined> | undefined;
    const errors = [Error("one"), Error("two")];
    const i18n = make({
      locale: "en",
      namespaces: [],
      loader: async () => {
        throw errors[calls++];
      },
      onError: (e) => {
        if (e.code == "load_failed" && !retry) retry = i18n.load("cart");
      },
    }).i18n;
    expect(await i18n.load("cart")).toBe(errors[0]);
    expect(await retry).toBe(errors[1]);
    expect(calls).toBe(2);
  });
});
