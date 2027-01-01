/**
 * A saved catalog on a Vite dev server: the page's script (`hotClient`) over real instances of the
 * core's development build, and the server's side (`catalogHot`) over real files, with a server
 * that has what the two read of Vite's. Real Vite: the tests of `@comvi/vite-plugin`; a browser:
 * step hot of scripts/examples-e2e.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../core/src/instance";
import { catalogHot, fingerprint, hotClient, type CatalogUpdate } from "../src/hot";
import { localeKey, LocalSource } from "../src/v2/local";

type Catalog = Record<string, string>;

describe("hotClient", () => {
  let page: {
    location: { reload(): void };
    document?: object;
    __COMVI_DEV__?: Set<never>;
  };
  let listener: ((update: CatalogUpdate) => void) | undefined;
  let said: string[];
  let asked: () => void;
  const hot = {
    on: (event: string, on: (update: any) => void) => {
      said.push(`on ${event}`);
      if (event === "comvi:catalog") listener = on;
      else asked = on as () => void;
    },
    send: (event: string, age?: number) => said.push(`send ${event} ${age}`),
  };
  const reloads = () => vi.mocked(page.location.reload).mock.calls.length;

  beforeEach(() => {
    page = { location: { reload: vi.fn() }, document: {} };
    said = [];
    listener = undefined;
    vi.stubGlobal("window", page);
    vi.stubGlobal("document", page.document);
  });

  /** Runs the script as the dev server's client does. */
  const run = (sum = fingerprint) => hotClient(hot, sum, localeKey, page);

  /** `served`: every version of every catalog, the last one as the file is now. */
  function save(pair: string, messages: Catalog, served: Record<string, Catalog[]>): void {
    listener!({
      pair,
      // As the server: no messages of a file it has never served.
      ...(served[pair] && { messages }),
      sum: fingerprint(messages),
      own: (served[pair] ?? []).map(fingerprint),
      served: Object.entries(served).map(([name, all]) => `${name} ${fingerprint(all.at(-1)!)}`),
    });
  }
  const EN = { "en:default": [{ hi: "Old" }, { hi: "New" }] };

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

  /** An instance whose German catalog is being loaded when `de.json` is saved. */
  async function savedWhileLoading() {
    let land!: (catalog: Catalog) => void;
    let fail!: (error: Error) => void;
    const loading = new Promise<Catalog>((resolve, reject) => ((land = resolve), (fail = reject)));
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      loader: () => loading,
      onError: () => {},
    });
    run();
    const switched = i18n.setLocale("de").catch(() => {});
    save(
      "de:default",
      { hi: "Neu" },
      { "en:default": [{ hi: "Hi" }], "de:default": [{ hi: "Alt" }, { hi: "Neu" }] },
    );
    expect(reloads()).toBe(0);
    return { i18n, switched, land, fail };
  }

  it("a load that ends after the save with the earlier version → the saved messages", async () => {
    const { i18n, switched, land } = await savedWhileLoading();

    land({ hi: "Alt" });
    await switched;

    expect(i18n.t("hi")).toBe("Neu");
    expect(reloads()).toBe(0);
  });

  it("a load that ends after the save with messages its loader changed → a reload", async () => {
    const { switched, land } = await savedWhileLoading();

    land({ hi: "ALT" });
    await switched;

    expect(reloads()).toBeGreaterThan(0);
  });

  it("a load of an earlier version ends under the saved messages → a reload, no removed key back", async () => {
    let land!: (catalog: Catalog) => void;
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      loader: () => new Promise<Catalog>((resolve) => (land = resolve)),
    });
    run();
    const switched = i18n.setLocale("de");
    i18n.add("de", { hi: "Alt" });
    const first = { hi: "Alt", gone: "Weg" };
    save(
      "de:default",
      { hi: "Neu" },
      { "en:default": [{ hi: "Hi" }], "de:default": [first, { hi: "Alt" }, { hi: "Neu" }] },
    );
    expect(reloads()).toBe(0);

    land(first);
    await switched;

    expect(reloads()).toBeGreaterThan(0);
  });

  it("the app adds a text after a save of more keys than a patch keeps → it stays", () => {
    const many = (text: string): Catalog =>
      Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`k${i}`, text]));
    const i18n = createI18n({ locale: "en", messages: { en: many("Old") } });
    run();
    save("en:default", many("New"), { "en:default": [many("Old"), many("New")] });

    i18n.add("en", { mine: "Mine" });

    expect((i18n.t as (key: string) => string)("k0")).toBe("New");
    expect(reloads()).toBe(0);
  });

  it("a load that fails after the save → a reload", async () => {
    const { switched, fail } = await savedWhileLoading();

    fail(new Error("offline"));
    await switched;

    expect(reloads()).toBeGreaterThan(0);
  });

  it("the page after such a reload → no reload of its own", async () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      loader: async () => ({ hi: "NEU" }),
    });
    run();

    await i18n.setLocale("de");

    expect(i18n.t("hi")).toBe("NEU");
    expect(reloads()).toBe(0);
  });

  it("an earlier version put back after the save (a server payload on its way) → the saved messages", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);

    i18n.add("en", { hi: "Old" });

    expect(i18n.t("hi")).toBe("New");
    expect(reloads()).toBe(0);
  });

  it("the app puts a text of its own in after the save → it stays", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);

    i18n.add("en", { hi: "Mine" });

    expect(i18n.t("hi")).toBe("Mine");
    expect(reloads()).toBe(0);
  });

  it("the earlier version arrives under another spelling of the locale → the saved messages", () => {
    const i18n = createI18n({ locale: "pt-br", messages: { "pt-br": { hi: "Old" } } });
    run();
    save("pt-br:default", { hi: "New" }, { "pt-br:default": [{ hi: "Old" }, { hi: "New" }] });

    i18n.add("pt-BR", { hi: "Old" });

    expect(i18n.t("hi", { locale: "pt-BR" })).toBe("New");
    expect(reloads()).toBe(0);
  });

  it("the earlier version arrives under another locale after the save → a reload", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);

    i18n.add("fr", { hi: "Old" });

    expect(reloads()).toBeGreaterThan(0);
  });

  it("another file has the earlier version's messages → left alone", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" }, de: { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { ...EN, "de:default": [{ hi: "Old" }] });

    expect(i18n.t("hi", { locale: "de" })).toBe("Old");
    expect(reloads()).toBe(0);
  });

  it("a file saved back to an earlier text → that text, and the one between is replaced", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);
    save("en:default", { hi: "Old" }, { "en:default": [{ hi: "New" }, { hi: "Old" }] });
    expect(i18n.t("hi")).toBe("Old");

    i18n.add("en", { hi: "New" });

    expect(i18n.t("hi")).toBe("Old");
    expect(reloads()).toBe(0);
  });

  it("a saved catalog the page does not have, all of its own served → left alone", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    run();

    save(
      "de:default",
      { hi: "Neu" },
      { "en:default": [{ hi: "Hi" }], "de:default": [{ hi: "Alt" }, { hi: "Neu" }] },
    );

    expect(reloads()).toBe(0);
    expect(i18n.has("hi", { locale: "de" })).toBe(false);
  });

  it("a saved catalog Vite never served, inline messages of another locale → left alone", () => {
    createI18n({ locale: "de", messages: { de: { hi: "Inline" } } });
    run();

    save("en:default", { hi: "New" }, {});

    expect(reloads()).toBe(0);
  });

  it("a saved catalog Vite never served, the page has one of its locale (fetched) → a reload", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Fetched" } } });
    run();

    save("en:default", { hi: "New" }, {});

    expect(reloads()).toBe(1);
  });

  it("a catalog Vite never served, fetched after one save and saved again → a reload", () => {
    const i18n = createI18n({ locale: "de" });
    run();
    save("en:default", { hi: "New" }, {});
    i18n.add("en", { hi: "New" });
    expect(reloads()).toBe(0);

    save("en:default", { hi: "Newer" }, {});

    expect(reloads()).toBe(1);
  });

  it("the same, after a save of another such catalog → a reload", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Fetched" } } });
    run();
    save("de:default", { hi: "Neu" }, {});
    expect(reloads()).toBe(0);

    save("en:default", { hi: "New" }, {});

    expect(reloads()).toBe(1);
  });

  it("a version the server has forgotten arrives after two saves → the saved messages", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);
    save("en:default", { hi: "Last" }, { "en:default": [{ hi: "Last" }] });

    i18n.add("en", { hi: "Old" });

    expect(i18n.t("hi")).toBe("Last");
    expect(reloads()).toBe(0);
  });

  it("the current version arrives under another locale after the save → left alone", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, EN);

    i18n.add("fr", { hi: "New" });

    expect(reloads()).toBe(0);
  });

  it("one catalog changes after a save → only that one is compared again", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" }, de: { hi: "Alt" } } });
    const sum = vi.fn(fingerprint);
    run(sum);
    save("en:default", { hi: "New" }, { ...EN, "de:default": [{ hi: "Alt" }] });
    sum.mockClear();

    i18n.add("de", { more: "Mehr" });

    expect(sum.mock.calls).toEqual([[{ hi: "Alt", more: "Mehr" }]]);
  });

  it("the saved file under another locale → a reload", () => {
    createI18n({ locale: "en-US", messages: { "en-US": { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("an instance that throws → a reload", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    vi.spyOn(i18n, "add").mockImplementation(() => {
      throw new Error("broken");
    });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it.each([
    ["of a version the script does not know", { v: 2 } as object],
    ["that throws", { v: 1, i: null }],
  ])("an entry %s, on two pages in a row → said, a reload only for a save", (_name, change) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    const s = () => ({ c: {}, b: [] });
    const others = [1, 2].map(() => ({ i: i18n, s, ...change }));
    const registry = () => new Set(others.map((other) => new WeakRef(other))) as never;

    for (const pages of [1, 2]) {
      page.__COMVI_DEV__ = registry();
      run();
      expect(warn).toHaveBeenCalledTimes(pages);
    }
    expect(reloads()).toBe(0);
    save("en:default", { hi: "New" }, EN);

    expect(reloads()).toBe(1);
  });

  it("nothing saved → the catalogs are not read", () => {
    run();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    const [ref] = page.__COMVI_DEV__! as Set<WeakRef<{ s(): unknown }>>;
    const read = vi.spyOn(ref!.deref()!, "s");

    i18n.add("en", { hi: "Mine" });

    expect(read).not.toHaveBeenCalled();
  });

  it("an instance collected → off the list with the next save", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    const gone = { deref: () => undefined };
    page.__COMVI_DEV__!.add(gone as never);

    save("en:default", { hi: "New" }, EN);

    expect(page.__COMVI_DEV__!.size).toBe(1);
    expect(reloads()).toBe(0);
  });

  it("the page listens → then says so, and its age when asked", () => {
    vi.spyOn(performance, "now").mockReturnValue(1234);
    run();
    asked();

    expect(said).toEqual([
      "on comvi:catalog",
      "on comvi:ready",
      "send comvi:ready undefined",
      "send comvi:ready 1234",
    ]);
  });

  it("in a worker (no document) → only says it is ready", () => {
    delete page.document;

    run();

    expect(said).toEqual(["on comvi:ready", "send comvi:ready undefined"]);
    expect("__COMVI_DEV__" in page).toBe(false);
  });

  it("the script as the server serves it → the new messages", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    const code = catalogHot([]).hooks.load("\0virtual:comvi-hot")!;
    const { __COMVI_DEV__ } = page;

    new Function("hot", "globalThis", code.replace("import.meta.hot", "hot"))(hot, {
      ...page,
      __COMVI_DEV__,
    });
    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(i18n.t("hi")).toBe("New");
    expect(reloads()).toBe(0);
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

describe("any order of saves, loads, failures and late payloads", () => {
  /** The file behind a locale: a loader may map several to one, and change what it reads. */
  const FILE: Record<string, string> = { en: "en", de: "de", DE: "de", "de-AT": "de", uk: "uk" };
  const loaded = (locale: string, text: string) => ({ hi: locale === "uk" ? `*${text}` : text });

  /** mulberry32: the same numbers for the same seed. */
  const random = (seed: number) => (below: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };

  it.each(Array.from({ length: 150 }, (_, seed) => seed))(
    "seed %i → at rest every catalog is its file's, and a save reloads the page once at most",
    async (seed) => {
      const pick = random(seed);
      const versions: Record<string, string[]> = { en: ["en0"], de: ["de0"], uk: ["uk0"] };
      const current = (locale: string) => versions[FILE[locale]!]!.at(-1)!;
      const served = new Set(["en"]);
      let listener!: (update: CatalogUpdate) => void;
      let asksReload = false;
      let instances: ReturnType<typeof createI18n>[] = [];
      let pending: (() => void)[] = [];
      let began = 0;
      let saves = 0;
      let reloads = 0;
      const flush = () => new Promise(setImmediate);

      const create = () =>
        instances.push(
          createI18n({
            locale: "en",
            messages: { en: loaded("en", current("en")) },
            onError: () => {},
            loader: (locale) => {
              // Read now, there later, or never.
              served.add(FILE[locale]!);
              const catalog = loaded(locale, current(locale));
              const fails = pick(5) === 0;
              return new Promise((resolve, reject) =>
                pending.push(() => (fails ? reject(new Error("offline")) : resolve(catalog))),
              );
            },
          }),
        );
      const begin = async () => {
        await Promise.all(instances.map((i18n) => i18n.destroy()));
        instances = [];
        pending = [];
        asksReload = false;
        began = versions.en!.length - 1;
        const page = { document: {}, location: { reload: () => (asksReload = true) } };
        vi.stubGlobal("window", page);
        vi.stubGlobal("document", page.document);
        create();
        const on = (event: string, heard: any) => event === "comvi:catalog" && (listener = heard);
        hotClient({ on, send() {} } as never, fingerprint, localeKey, page as never);
      };
      const actions = [
        () => {
          const file = ["en", "de", "uk"][pick(3)]!;
          const texts = versions[file]!;
          // A new text, or back to an earlier one.
          texts.push(pick(4) ? `${file}${texts.length}` : texts[pick(texts.length)]!);
          saves++;
          const sums = [...new Set([...texts].reverse())]
            .reverse()
            .map((hi) => fingerprint({ hi }));
          listener({
            pair: `${file}:default`,
            ...(served.has(file) && { messages: { hi: texts.at(-1)! } }),
            sum: fingerprint({ hi: texts.at(-1)! }),
            own: served.has(file) ? sums.slice(-10) : [],
            served: [...served].map((f) => `${f}:default ${fingerprint({ hi: current(f) })}`),
          });
        },
        () => {
          const locale = Object.keys(FILE)[pick(5)]!;
          instances[pick(instances.length)]!.setLocale(locale).catch(() => {});
        },
        () => pending.splice(pick(pending.length || 1), 1)[0]?.(),
        () => {
          // A server's payload: the page asked for it, and some saves came since.
          const texts = versions.en!;
          const text = texts[began + pick(texts.length - began)]!;
          instances[pick(instances.length)]!.add("en", loaded("en", text));
        },
        () => void (instances.length < 2 && create()),
      ];
      const settle = async () => {
        await flush();
        if (!asksReload) return;
        reloads++;
        await begin();
        await flush();
      };
      await begin();

      for (let step = 0; step < 60; step++) {
        actions[pick(actions.length)]!();
        await settle();
      }
      while (pending.length) {
        pending.shift()!();
        await settle();
      }

      expect(reloads).toBeLessThanOrEqual(saves);
      for (const ref of (window as any).__COMVI_DEV__)
        for (const [locale, slot] of Object.entries<any>(ref.deref().s().c.default))
          expect([locale, { ...slot.m, ...slot.p }]).toEqual([
            locale,
            loaded(locale, current(locale)),
          ]);
    },
  );
});

describe("catalogHot", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  /** A folder with `en.json`, a server over it, and one page that is ready. */
  function setup() {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "comvi-hot-")));
    roots.push(root);
    const file = path.join(root, "en.json");
    const write = (text: string, name = file) => fs.writeFileSync(name, text);
    write('{"hi":"Old"}');
    const errors: string[] = [];
    const changed: string[] = [];
    const hot = catalogHot([new LocalSource({ dir: root })], (_file, message) =>
      errors.push(message),
    );
    const sent: any[] = [];
    const client = { send: (message: unknown) => void sent.push(message) };
    let ready!: (age: number | undefined, from: object) => void;
    const server = {
      ws: {
        clients: new Set([client]),
        on: (_event: string, listener: typeof ready) => {
          ready = listener;
          ready(undefined, client);
          ready(0, client);
          sent.length = 0;
        },
      },
      moduleGraph: { onFileChange: (name: string) => void changed.push(name) },
    };
    hot.open(server as never);
    const transform = (code: string, id = file, resolve = async (): Promise<any> => null) =>
      hot.hooks.transform.call({ resolve }, code, id);
    let timestamp = 0;
    const save = (modules: unknown[] = []) =>
      hot.save(server as never, { file, modules, timestamp: ++timestamp });
    return {
      root,
      file,
      server,
      hot,
      write,
      errors,
      changed,
      sent,
      transform,
      save,
      /** Another page connects and is asked; `answer(age)`: what it is sent for that. */
      connect: () => {
        const got: unknown[] = [];
        const page = { send: (message: unknown) => void got.push(message) };
        ready(undefined, page);
        return (age: number) => (got.splice(0), ready(age, page), got);
      },
    };
  }
  const RELOAD = { type: "full-reload", path: "*" };
  const WORKER = { url: "/w.js?worker_file", importers: new Set(), acceptedHmrDeps: new Set() };

  it("a version is what Vite served, not what the file holds by then", async () => {
    const { write, sent, transform, save } = setup();
    write('{"hi":"New"}');

    await transform('{"hi":"Old"}');
    await save();

    expect(sent[0].data.own).toEqual([fingerprint({ hi: "Old" }), fingerprint({ hi: "New" })]);
  });

  it("a file with a byte order mark → read as without it", async () => {
    const { write, sent, transform, save } = setup();
    await transform('\uFEFF{"hi":"Old"}');
    write('\uFEFF{"hi":"New"}');

    await save();

    expect(sent[0].data).toMatchObject({
      messages: { hi: "New" },
      own: [fingerprint({ hi: "Old" }), fingerprint({ hi: "New" })],
    });
  });

  /** The server's clocks: the monotonic one and, `shift` ms off, the wall clock. */
  function clock() {
    const at = { time: 1_000, shift: 0 };
    vi.spyOn(performance, "now").mockImplementation(() => at.time);
    vi.spyOn(Date, "now").mockImplementation(() => at.time + at.shift);
    return at;
  }

  // The save is at 1,000; the page is asked at 1,050 and answers at once.
  it.each([
    ["began before it → a reload", 900, 1_050, 0, [RELOAD]],
    ["began before it, the answer is handled 200 ms later → a reload", 900, 1_250, 0, [RELOAD]],
    ["began after it → nothing", 1_010, 1_050, 0, []],
    ["began after it, the wall clock was set back since → nothing", 1_010, 1_050, -300_000, []],
  ])("a page connects after a save, %s", async (_name, began, handled, shift, expected) => {
    const { save, connect } = setup();
    const at = clock();
    await save();
    Object.assign(at, { time: 1_050, shift });
    const answer = connect();
    at.time = handled;

    expect(answer(1_050 - began)).toEqual(expected);
  });

  it.each([1, 5_000])(
    "pages reloaded one after another, each message %i ms on its way → one more at most",
    async (delay) => {
      const { save, connect } = setup();
      const at = clock();
      await save();
      let reloads = 0;
      for (let reloaded = true; reloaded && reloads < 10; reloads += Number(reloaded)) {
        // The page gets the reload and begins, connects 20 ms later, is asked, answers.
        const began = (at.time += delay);
        at.time += 20;
        const answer = connect();
        const age = (at.time += delay) - began;
        at.time += delay;
        reloaded = answer(age).length > 0;
      }

      expect(reloads).toBeLessThanOrEqual(1);
    },
  );

  it("nothing saved → no reload for a page older than the server", () => {
    const { connect } = setup();

    expect(connect()(1e9)).toEqual([]);
  });

  it("11 versions served → the last 10 are remembered", async () => {
    const { write, sent, transform, save } = setup();
    for (let i = 0; i < 11; i++) await transform(`{"hi":"${i}"}`);
    write('{"hi":"10"}');

    await save();

    expect(sent[0].data.own).toHaveLength(10);
    expect(sent[0].data.own).not.toContain(fingerprint({ hi: "0" }));
    expect(sent[0].data.own.at(-1)).toBe(fingerprint({ hi: "10" }));
  });

  it("a version served again → the last to be forgotten", async () => {
    const { write, sent, transform, save } = setup();
    for (let i = 0; i < 10; i++) await transform(`{"hi":"${i}"}`);
    await transform('{"hi":"0"}');
    write('{"hi":"10"}');

    await save();

    expect(sent[0].data.own).toContain(fingerprint({ hi: "0" }));
    expect(sent[0].data.own).not.toContain(fingerprint({ hi: "1" }));
  });

  it("the server restarted with another file template → the pair it gives the file", async () => {
    const { root, write, server, sent, transform } = setup();
    fs.mkdirSync(path.join(root, "de"));
    const [first, second] = [path.join(root, "de/en.json"), path.join(root, "de/fr.json")];
    write('{"hi":"Old"}', first);
    write('{"hi":"New"}', second);
    await transform('{"hi":"Old"}', first);
    const restarted = { ...server, ws: { ...server.ws } };
    const again = catalogHot([
      new LocalSource({ dir: root, fileTemplate: "{languageTag}/{namespace}.json" }),
    ]);
    again.open(restarted as never);

    await again.hooks.transform.call({ resolve: async () => null }, '{"hi":"Old"}', first);
    await again.save(restarted as never, { file: second, modules: [], timestamp: 9 });

    expect(sent[0].data).toMatchObject({
      pair: "de:fr",
      served: [`de:en ${fingerprint({ hi: "Old" })}`],
    });
  });

  it("one file event, handled by two plugins → sent once", async () => {
    const { file, server, hot, sent } = setup();
    const event = { file, modules: [], timestamp: 1 };

    const handled = await Promise.all([
      hot.save(server as never, event),
      hot.save(server as never, event),
    ]);

    expect(handled).toEqual([true, true]);
    expect(sent).toHaveLength(1);
  });

  it("two plugins, one after the other, and two events 55 ms apart, a worker imports the file → a reload", async () => {
    const { file, server, hot, sent } = setup();
    // Vite runs the hooks of one event in turn; one that returns [] leaves the next no modules.
    const event = async (timestamp: number) => {
      await hot.save(server as never, { file, modules: [WORKER], timestamp });
      await hot.save(server as never, { file, modules: [], timestamp });
    };

    const first = event(1);
    await new Promise((resolve) => setTimeout(resolve, 55));
    await Promise.all([first, event(2)]);

    expect(sent).toEqual([RELOAD]);
  });

  it("the server is restarted while a save is read → nothing for the pages of the new one", async () => {
    const { server, sent, save } = setup();
    const page = { send: vi.fn() };

    const saved = save();
    server.ws = { ...server.ws, clients: new Set([page]) };

    expect(await saved).toBe(true);
    expect(page.send).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it("a file that is another one on every read → a reload, not one of its versions", async () => {
    const { sent, save } = setup();
    let version = 0;
    vi.spyOn(fs, "readFileSync").mockImplementation(() => `{"hi":"${version++}"}`);

    await save();

    expect(sent).toEqual([RELOAD]);
  });

  it("two reads 60 ms apart, longer than the watcher leaves writes out for", async () => {
    const { save } = setup();
    const wait = vi.spyOn(globalThis, "setTimeout");

    await save();

    expect(wait.mock.calls.map(([, ms]) => ms)).toEqual([60]);
  });

  it("a write right after the event, with no event of its own → its content", async () => {
    const { write, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');

    const saved = save();
    write('{"hi":"Second"}');
    await saved;

    expect(sent.map(({ data }) => data.messages)).toEqual([{ hi: "Second" }]);
  });

  it("half a file read three times, then the whole → the whole one, nothing reported", async () => {
    const { write, errors, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');
    write('{"hi":"Whole"}');
    const read = vi.spyOn(fs, "readFileSync");
    for (let i = 0; i < 3; i++) read.mockReturnValueOnce('{"hi":');

    await save();

    expect(sent.map(({ data }) => data.messages)).toEqual([{ hi: "Whole" }]);
    expect(errors).toEqual([]);
  });

  it("a save while the one before is being read → sent once, with the last content", async () => {
    const { write, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');
    write('{"hi":"First"}');
    const first = save();
    write('{"hi":"Second"}');

    await Promise.all([first, save()]);

    expect(sent.map(({ data }) => data.messages)).toEqual([{ hi: "Second" }]);
  });

  it("a file deleted while its save is read → nothing sent, no error", async () => {
    const { file, errors, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');

    const saved = save();
    fs.rmSync(file);

    expect(await saved).toBe(true);
    expect(sent).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("a file that does not parse, imported by a worker → reported, no reload", async () => {
    const { write, errors, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');
    write('{"hi":');

    await save([WORKER]);

    expect(sent).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("a file that holds an array → reported, nothing sent", async () => {
    const { write, errors, sent, save } = setup();
    write("[]");

    await save();

    expect(sent).toEqual([]);
    expect(errors).toEqual(["a catalog is a JSON object of keys to messages"]);
  });

  it("a file imported by a worker → a reload", async () => {
    const { sent, transform, save } = setup();
    await transform('{"hi":"Old"}');

    await save([WORKER]);

    expect(sent).toEqual([RELOAD]);
  });

  it("two served files of one locale and namespace → a reload on a save of either", async () => {
    const { root, file, write, changed, sent, transform, save } = setup();
    fs.mkdirSync(path.join(root, "default"));
    const other = path.join(root, "default/en.json");
    write('{"hi":"Twin"}', other);
    await transform('{"hi":"Old"}');
    await transform('{"hi":"Twin"}', other);

    await save();

    expect(changed).toEqual([file, other]);
    expect(sent).toEqual([RELOAD]);
  });

  it("the other file of the pair is deleted since → the messages", async () => {
    const { root, sent, transform, save } = setup();
    await transform('{"hi":"Old"}');
    await transform('{"hi":"Old"}', path.join(root, "default/en.json"));

    await save();

    expect(sent[0]).toMatchObject({ event: "comvi:catalog" });
  });

  it("Vite's client is not found the first time → looked for again", async () => {
    const { transform } = setup();
    const client = "/vite/client.mjs";
    await transform("", client, () => Promise.reject(new Error("closed")));

    const result = await transform("", client, async () => ({ id: client }));

    expect(result!.code).toContain('import("virtual:comvi-hot")');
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
