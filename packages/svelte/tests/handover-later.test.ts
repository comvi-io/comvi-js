/**
 * A later server payload through `applyHandover(i18n, catalogs)` (SvelteKit's `data` after a
 * client navigation), with the contract of React's `<I18nHandover catalogs>`: a slot in the
 * payload replaces the instance's slot whole (a key it lacks is gone, `{}` is empty, `null` is a
 * failed server result); a slot it omits is left as it is; `add()` stays a patch.
 */
import { flushSync, mount, unmount, type Component } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { applyHandover, handover, type Handover } from "../src";
import Later from "./fixtures/Later.svelte";
import { make, manualLoader, settle, strip } from "./helpers";

type Catalogs = Handover["catalogs"];

/** Mounts the layout with its first payload; `next()` hands it a later one. */
const layout = (
  i18n: Parameters<typeof applyHandover>[0],
  first: Catalogs,
  keys: string[],
  ns?: string,
  reread = false,
) => {
  const target = document.createElement("div");
  const out: { next?: (d: unknown) => void } = {};
  const frames: string[] = [];
  const app = mount(Later as Component<any>, {
    target,
    props: { i18n, first: { catalogs: first }, keys, ns, out, frames, reread },
  });
  flushSync();
  return {
    frames,
    /** Each key's paragraph, `locale|text`. */
    text: () => [...target.querySelectorAll("p")].map((p) => strip(p.textContent!)),
    next: (catalogs: Catalogs) => {
      out.next!({ catalogs });
      flushSync();
    },
    stop: () => unmount(app),
  };
};

describe("a later payload replaces the slots it carries", () => {
  it("a key the server no longer has renders as the key, as React's handover renders it; {} empties the slot", () => {
    const first = { default: { uk: { a: "A", b: "B v1" } } };
    const { i18n, errors } = make({ locale: "uk", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    expect(l.text()).toEqual(["uk|A", "uk|B v1"]);
    l.next({ default: { uk: { a: "A2" } } });
    expect(l.text()).toEqual(["uk|A2", "uk|b"]);
    expect(i18n.t("b")).toBe("b");
    l.next({ default: { uk: {} } });
    expect(l.text()).toEqual(["uk|a", "uk|b"]);
    // Only the keys rendered missing are reported; applying the payload reports nothing.
    expect(new Set(errors.map((e) => e.code))).toEqual(new Set(["missing_key"]));
    l.stop();
  });

  it("a key the server removed falls back to the fallback locale's text", () => {
    const first = { default: { uk: { a: "А", b: "Б" }, en: { a: "A", b: "B" } } };
    const { i18n } = make({ locale: "uk", fallbackLocale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    expect(l.text()).toEqual(["uk|А", "uk|Б"]);
    l.next({ default: { uk: { a: "А2" }, en: { a: "A", b: "B" } } });
    expect(l.text()).toEqual(["uk|А2", "uk|B"]);
  });

  it("a slot the payload omits is left as it is, and comes back replaced, not merged", () => {
    const first = { default: { en: { a: "A", b: "B" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next({ other: { en: { x: "X" } } });
    expect(l.text()).toEqual(["en|A", "en|B"]);
    expect(i18n.t("x", { ns: "other" } as never)).toBe("X");
    l.next({ default: { en: { a: "A2" } } });
    expect(l.text()).toEqual(["en|A2", "en|b"]);
    // The omitted slot of the previous payload stays.
    expect(i18n.t("x", { ns: "other" } as never)).toBe("X");
  });

  it("add() stays a patch on top: the next payload carrying the slot replaces it", () => {
    const first = { default: { en: { a: "A" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "c"]);
    i18n.add("en", { c: "C" });
    flushSync();
    expect(l.text()).toEqual(["en|A", "en|C"]);
    l.next({ default: { en: { a: "A2" } } });
    expect(l.text()).toEqual(["en|A2", "en|c"]);
  });

  it("a slot of another locale replaces that locale's slot and switches nothing", async () => {
    const m = manualLoader();
    const first = { default: { en: { a: "A" }, de: { a: "A-de", b: "B-de" } } };
    const { i18n } = make({ locale: "en", loader: m.load, catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next({ default: { de: { a: "A-de2" } } });
    expect([i18n.locale, l.text()]).toEqual(["en", ["en|A", "en|b"]]);
    await i18n.setLocale("de");
    await settle();
    expect(l.text()).toEqual(["de|A-de2", "de|b"]);
    expect(m.requested).toEqual([]);
  });
});

describe("a null slot: the load failed on the server", () => {
  it("drops the catalog the instance held; the fallback renders; nothing is asked until an explicit retry", async () => {
    const m = manualLoader();
    const first = { default: { uk: { a: "А" }, en: { a: "A" } } };
    const { i18n, errors } = make({
      locale: "uk",
      fallbackLocale: "en",
      loader: m.load,
      catalogs: first,
    });
    const l = layout(i18n, first, ["a"]);
    expect(l.text()).toEqual(["uk|А"]);
    l.next({ default: { uk: null, en: { a: "A" } } });
    expect(l.text()).toEqual(["uk|A"]);
    await settle();
    expect(m.requested).toEqual([]);
    expect(errors.map((e) => e.code)).toEqual([]);
    // The user's explicit retry keeps its contract: one request.
    void i18n.load("default");
    await settle();
    expect(m.requested).toEqual(["uk:default"]);
    await m.answer("uk:default", { a: "А2" });
    expect(l.text()).toEqual(["uk|А2"]);
  });

  it("wins over a load of the pair in flight: its late answer is ignored, isFetching ends at once", async () => {
    const m = manualLoader();
    const first = { default: { uk: {}, en: {} } };
    const { i18n } = make({ locale: "uk", fallbackLocale: "en", loader: m.load, catalogs: first });
    const l = layout(i18n, first, ["title"], "admin");
    await settle();
    expect(m.requested).toEqual(["uk:admin", "en:admin"]);
    expect(l.frames.at(-1)).toBe("false/true|uk:title");
    l.next({ admin: { uk: null, en: { title: "Admin" } } });
    // The render after the payload knows the pair failed: no loading frame, the fallback text.
    expect(l.frames.at(-1)).toBe("true/false|uk:Admin");
    await m.answer("uk:admin", { title: "late" });
    expect(l.text()).toEqual(["uk|Admin"]);
    expect(i18n.t("title", { ns: "admin" } as never)).toBe("Admin");
    await m.answer("en:admin", { title: "Admin" });
    await i18n.ready;
    expect(l.frames.at(-1)).toBe("true/false|uk:Admin");
  });

  it("null → catalog → null: each payload is the slot's state", () => {
    const p = (uk: Record<string, string> | null) => ({ default: { uk, en: { a: "A" } } });
    const { i18n } = make({ locale: "uk", fallbackLocale: "en", catalogs: p(null) });
    const l = layout(i18n, p(null), ["a"]);
    expect(l.text()).toEqual(["uk|A"]);
    l.next(p({ a: "А" }));
    expect(l.text()).toEqual(["uk|А"]);
    l.next(p(null));
    expect(l.text()).toEqual(["uk|A"]);
  });
});

describe("readiness and requests", () => {
  it("a payload for the namespaces on screen keeps isReady and never shows a loading frame", () => {
    const first = { default: { en: { a: "A", b: "B" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next({ default: { en: { a: "A2" } } });
    expect(l.frames.at(-1)).toBe("true/false|en:A2,en:b");
    l.next({ default: { en: { a: "A3", b: "B3" } } });
    expect(new Set(l.frames.map((f) => f.split("|")[0]))).toEqual(new Set(["true/false"]));
    expect(l.frames.at(-1)).toBe("true/false|en:A3,en:B3");
  });

  it("asks the loader for nothing the payload brought, the first payload applied again included", async () => {
    const m = manualLoader();
    const first = { default: { en: { a: "A" } }, admin: { en: { title: "Admin", sub: "Sub" } } };
    const { i18n } = make({ locale: "en", loader: m.load, catalogs: first });
    const l = layout(i18n, first, ["title", "sub"], "admin");
    await settle();
    l.next({ default: { en: { a: "A" } }, admin: { en: { title: "Admin 2" } } });
    await settle();
    expect(m.requested).toEqual([]);
    expect(l.text()).toEqual(["en|Admin 2", "en|sub"]);
  });

  it("a payload taken from a server instance's handover() is accepted as it is", () => {
    const { i18n: server } = make({
      locale: "en",
      timeZone: "UTC",
      catalogs: { default: { en: { a: "A2" } } },
    });
    const first = { default: { en: { a: "A", b: "B" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next(JSON.parse(JSON.stringify(handover(server))).catalogs);
    expect(l.text()).toEqual(["en|A2", "en|b"]);
  });

  it("a slot under a locale that is not a tag is reported through onError and changes nothing; the other slots apply", () => {
    const first = { default: { en: { a: "A", b: "B" } } };
    const { i18n, errors } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next({ default: { "!!": { a: "x" }, en: { b: "B2" } } });
    expect(l.text()).toEqual(["en|a", "en|B2"]);
    expect(errors.map((e) => e.code).filter((c) => c !== "missing_key")).toEqual([
      "invalid_locale",
    ]);
  });

  it("own __proto__ and constructor keys of a payload are plain data", () => {
    const first = { default: { en: { a: "A" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a"]);
    l.next(
      JSON.parse(
        '{"__proto__":{"en":{"p":"P"}},"constructor":{"en":{"c":"C"}},"default":{"en":{"a":"A2","__proto__":"x"}}}',
      ),
    );
    expect(l.text()).toEqual(["en|A2"]);
    expect(i18n.t("p", { ns: "__proto__" } as never)).toBe("P");
    expect(i18n.t("c", { ns: "constructor" } as never)).toBe("C");
    expect(i18n.t("__proto__" as never)).toBe("x");
    expect(({} as Record<string, unknown>).en).toBeUndefined();
  });

  it("only the payload's own namespaces and locales apply: inherited ones are ignored", () => {
    const { i18n } = make({ locale: "en", messages: { en: { a: "A" } }, onError() {} });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const payload = Object.create({ evil: { en: { a: "X" } } });
    payload.default = Object.create({ de: { a: "Y" } });
    payload.default.en = { a: "A2" };
    applyHandover(i18n, payload);
    expect(i18n.t("a")).toBe("A2");
    expect(i18n.t("a", { ns: "evil" } as never)).toBe("a");
    expect(i18n.t("a", { locale: "de" })).toBe("a");
    warn.mockRestore();
  });
});

describe("applied once per payload object", () => {
  it("an effect that runs again on a publish does not abort a retry after a null slot", async () => {
    const m = manualLoader();
    const first = { default: { uk: null, en: { a: "A" } } };
    const { i18n } = make({ locale: "uk", fallbackLocale: "en", loader: m.load, catalogs: first });
    const l = layout(i18n, first, ["a"], undefined, true);
    expect(l.text()).toEqual(["uk|A"]);
    const retry = i18n.load("default");
    await settle();
    expect(m.requested).toEqual(["uk:default"]);
    await m.answer("uk:default", { a: "А" });
    expect(await retry).toBeUndefined();
    expect(l.text()).toEqual(["uk|А"]);
  });

  it("an effect that runs again on a publish keeps an add() patch", () => {
    const first = { default: { en: { a: "A" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "zz"], undefined, true);
    i18n.add("en", { zz: "patched" });
    flushSync();
    expect(l.text()).toEqual(["en|A", "en|patched"]);
  });

  it("the same object after another one applies again", () => {
    const first = { default: { en: { a: "A" } } };
    const second = { default: { en: { a: "A2", b: "B2" } } };
    const { i18n } = make({ locale: "en", catalogs: first });
    const l = layout(i18n, first, ["a", "b"]);
    l.next(second);
    expect(l.text()).toEqual(["en|A2", "en|B2"]);
    l.next(first);
    expect(l.text()).toEqual(["en|A", "en|b"]);
  });

  it("is per instance: one payload object given to two instances applies to both", () => {
    const payload = { default: { en: { a: "A" } } };
    const one = make({ locale: "en" }).i18n;
    const two = make({ locale: "en" }).i18n;
    applyHandover(one, payload);
    applyHandover(two, payload);
    expect([one.t("a"), two.t("a")]).toEqual(["A", "A"]);
  });
});

describe("a payload that is missing", () => {
  it("is a silent no-op, before and after a payload was applied", () => {
    const { i18n } = make({ locale: "en" });
    const missing = undefined as unknown as Catalogs;
    expect(() => applyHandover(i18n, missing)).not.toThrow();
    applyHandover(i18n, { default: { en: { a: "A" } } });
    expect(() => applyHandover(i18n, missing)).not.toThrow();
    expect(i18n.t("a")).toBe("A");
  });
});
