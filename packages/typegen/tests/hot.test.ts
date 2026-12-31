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
    send: (event: string, age?: number) => said.push(`send ${event} ${typeof age}`),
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
  const run = () => hotClient(hot, fingerprint, localeKey, page);

  /** `served`: every version of every catalog; `twin`: those of a second file of `pair`. */
  function save(
    pair: string,
    messages: Catalog,
    served: Record<string, Catalog[]>,
    twin?: Catalog[],
  ): void {
    const { [pair]: own = [], ...others } = served;
    listener!({
      pair,
      messages,
      own: own.map(fingerprint),
      others: Object.fromEntries(
        Object.entries(twin ? { ...others, [pair]: twin } : others).map(([name, versions]) => [
          name,
          versions.map(fingerprint),
        ]),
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

  it("the app puts an earlier text back after the save → it stays", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();
    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    i18n.add("en", { hi: "Old" });

    expect(i18n.t("hi")).toBe("Old");
    expect(reloads()).toBe(0);
  });

  it("a saved catalog the page does not have, all of its own served → left alone", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    run();

    save(
      "de:default",
      { hi: "Neu" },
      { "en:default": [{ hi: "Hi" }], "de:default": [{ hi: "Alt" }] },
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

  it("the saved file under another locale → a reload", () => {
    createI18n({ locale: "en-US", messages: { "en-US": { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }, { hi: "New" }] });

    expect(reloads()).toBe(1);
  });

  it("two files of the saved pair, the page has the other one → left alone", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Twin" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }] }, [{ hi: "Twin" }]);

    expect(i18n.t("hi")).toBe("Twin");
    expect(reloads()).toBe(0);
  });

  it("two files of the saved pair with the same messages → a reload", () => {
    createI18n({ locale: "en", messages: { en: { hi: "Old" } } });
    run();

    save("en:default", { hi: "New" }, { "en:default": [{ hi: "Old" }] }, [{ hi: "Old" }]);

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

  it("an entry of a version the script does not know → a reload", () => {
    const i18n = createI18n({ locale: "en" });
    const next = { v: 2, i: i18n, s: () => ({ c: {}, b: [] }) };
    page.__COMVI_DEV__ = new Set([new WeakRef(next)]) as never;

    run();

    expect(reloads()).toBe(1);
  });

  it("the page listens → then says so, and its age when asked", () => {
    run();
    asked();

    expect(said).toEqual([
      "on comvi:catalog",
      "on comvi:ready",
      "send comvi:ready undefined",
      "send comvi:ready number",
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
    const hot = catalogHot([new LocalSource({ dir: root })], (_file, message) =>
      errors.push(message),
    );
    const sent: any[] = [];
    const client = { send: (message: unknown) => void sent.push(message) };
    let ready!: (age: number, from: object) => void;
    const server = {
      ws: {
        clients: new Set([client]),
        on: (_event: string, listener: typeof ready) => {
          ready = listener;
          ready(0, client);
        },
      },
      moduleGraph: { onFileChange() {} },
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
      sent,
      transform,
      save,
      ready: (age: number) => ready(age, client),
    };
  }
  const RELOAD = { type: "full-reload", path: "*" };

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

  it.each([
    ["a fraction of a millisecond before it, which is rounding", 0.9, []],
    ["5 ms before it", 5, [RELOAD]],
  ])("a page connects after a save and began %s", async (_name, age, expected) => {
    const { sent, save, ready } = setup();
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    await save();
    sent.length = 0;

    ready(age);

    expect(sent).toEqual(expected);
  });

  it("51 versions served → the last 50 are remembered", async () => {
    const { write, sent, transform, save } = setup();
    for (let i = 0; i < 51; i++) await transform(`{"hi":"${i}"}`);
    write('{"hi":"50"}');

    await save();

    expect(sent[0].data.own).toHaveLength(50);
    expect(sent[0].data.own).not.toContain(fingerprint({ hi: "0" }));
    expect(sent[0].data.own.at(-1)).toBe(fingerprint({ hi: "50" }));
  });

  it("a version served again → the last to be forgotten", async () => {
    const { write, sent, transform, save } = setup();
    for (let i = 0; i < 50; i++) await transform(`{"hi":"${i}"}`);
    await transform('{"hi":"0"}');
    write('{"hi":"50"}');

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
    const again = catalogHot([
      new LocalSource({ dir: root, fileTemplate: "{languageTag}/{namespace}.json" }),
    ]);
    again.open(server as never);

    await again.hooks.transform.call({ resolve: async () => null }, '{"hi":"Old"}', first);
    await again.save(server as never, { file: second, modules: [], timestamp: 9 });

    expect(sent[0].data).toMatchObject({
      pair: "de:fr",
      others: { "de:en": [fingerprint({ hi: "Old" })] },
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

  it("a write right after the event, with no event of its own → its content", async () => {
    const { write, sent, save } = setup();

    const saved = save();
    write('{"hi":"Second"}');
    await saved;

    expect(sent.map(({ data }) => data.messages)).toEqual([{ hi: "Second" }]);
  });

  it("half a file read three times, then the whole → the whole one, nothing reported", async () => {
    const { write, errors, sent, save } = setup();
    write('{"hi":"Whole"}');
    const read = vi.spyOn(fs, "readFileSync");
    for (let i = 0; i < 3; i++) read.mockReturnValueOnce('{"hi":');

    await save();

    expect(sent.map(({ data }) => data.messages)).toEqual([{ hi: "Whole" }]);
    expect(errors).toEqual([]);
  });

  it("a save while the one before is being read → sent once, with the last content", async () => {
    const { write, sent, save } = setup();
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

    await save([{ url: "/w.js?worker_file", importers: new Set(), acceptedHmrDeps: new Set() }]);

    expect(sent).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("a file imported by a worker → a reload", async () => {
    const { sent, transform, save } = setup();
    await transform('{"hi":"Old"}');

    await save([{ url: "/w.js?worker_file", importers: new Set(), acceptedHmrDeps: new Set() }]);

    expect(sent).toEqual([RELOAD]);
  });

  it("another file deleted since → no longer among the versions", async () => {
    const { root, write, sent, transform, save } = setup();
    const other = path.join(root, "de.json");
    write('{"hi":"Hallo"}', other);
    await transform('{"hi":"Hallo"}', other);
    fs.rmSync(other);

    await save();

    expect(sent[0].data.others).toEqual({});
  });

  it("a file served under another name of the same file → its own versions", async () => {
    const { root, file, sent, transform, save } = setup();
    fs.mkdirSync(path.join(root, "default"));
    const alias = path.join(root, "default/en.json");
    fs.symlinkSync(file, alias);

    await transform('{"hi":"Older"}', alias);
    await save();

    expect(sent[0].data).toMatchObject({
      own: [fingerprint({ hi: "Older" }), fingerprint({ hi: "Old" })],
      others: {},
    });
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
