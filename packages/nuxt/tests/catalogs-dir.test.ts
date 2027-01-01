// @vitest-environment node
/**
 * `comvi.catalogs`: the module builds the catalog map of a directory into the generated options
 * module (`#build/comvi.options`, Nitro's `#comvi/options`). The module is evaluated as Nuxt
 * would bundle it: written to a file and imported, its catalogs real JSON files.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "@comvi/core";
import { cdn } from "@comvi/core/cdn";
import { isWithin } from "../src/catalogs";

type Template = { filename: string; getContents: () => string };

const kit = {
  addVitePlugin: vi.fn<(plugin: any, options: unknown) => void>(),
  findPath: vi.fn<(specifier: string, options: { cwd: string }) => Promise<string | null>>(),
  addTemplate: vi.fn<(template: Template) => { filename: string; dst: string }>(),
  updateTemplates: vi.fn<(options: { filter: (t: { filename: string }) => boolean }) => void>(),
};

/** The module's own watcher of a directory Nuxt does not watch (`node:fs` `watch`). */
const fsWatch = vi.hoisted(() => ({
  calls: [] as { dir: string; options: unknown; listener: () => void; close: () => void }[],
}));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  const watch = (dir: string, options: unknown, listener: () => void) => {
    const watcher = { on: () => watcher, close: vi.fn() };
    fsWatch.calls.push({ dir, options, listener, close: watcher.close });
    return watcher;
  };
  return { ...fs, default: { ...fs, watch }, watch };
});

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (id: string) => `/resolved/${id}` }),
  findPath: (specifier: string, options: { cwd: string }) => kit.findPath(specifier, options),
  addPlugin: () => {},
  addVitePlugin: (plugin: unknown, options: unknown) => kit.addVitePlugin(plugin, options),
  addTemplate: (template: Template) => kit.addTemplate(template),
  addImports: () => {},
  addComponent: () => {},
  addServerImports: () => {},
  addServerPlugin: () => {},
  addRouteMiddleware: () => {},
  extendPages: () => {},
  updateTemplates: (options: { filter: (t: { filename: string }) => boolean }) =>
    kit.updateTemplates(options),
}));

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A project root with `files` (path → JSON value or text) under it. */
function project(files: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), "comvi-nuxt-catalogs-"));
  dirs.push(root);
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), typeof value === "string" ? value : JSON.stringify(value));
  }
  return root;
}

function nuxtAt(root: string, dev = false, prepare = false) {
  const hooks: Record<string, ((...args: any[]) => unknown)[]> = {};
  return {
    hooks,
    hook: (name: string, fn: (...args: any[]) => unknown) => (hooks[name] ??= []).push(fn),
    options: {
      dev,
      _prepare: prepare,
      runtimeConfig: { public: {} },
      srcDir: join(root, "app"),
      rootDir: root,
      buildDir: join(root, ".nuxt"),
      watch: [] as (string | RegExp)[],
      build: { transpile: [] as string[] },
      vite: { optimizeDeps: { include: [] as string[] } },
    },
  };
}

async function setup(root: string, comvi: Record<string, unknown>, nuxt = nuxtAt(root)) {
  vi.resetModules();
  const definition = (await import("../src/module")).default as any;
  await definition.setup(
    { locales: ["en", "uk"], defaultLocale: "en", timeZone: "UTC", ...comvi },
    nuxt,
  );
  return nuxt;
}

const contents = () =>
  kit.addTemplate.mock.calls
    .map(([t]) => t)
    .find((t) => t.filename === "comvi.options.mjs")!
    .getContents();

let evaluated = 0;
/** The generated options module, imported as the app's bundle imports it. */
async function evaluate(root: string): Promise<{ options: (event: unknown) => any }> {
  const file = join(root, `comvi.options.${evaluated++}.mjs`);
  writeFileSync(file, contents());
  return import(/* @vite-ignore */ file);
}

const CATALOGS = {
  "i18n/locales/en.json": { title: "Home" },
  "i18n/locales/uk.json": { title: "Головна" },
  "i18n/locales/account/en.json": { title: "Account" },
};

beforeEach(() => {
  kit.findPath.mockReset().mockResolvedValue(null);
  kit.addTemplate
    .mockReset()
    .mockImplementation((t) => ({ filename: t.filename, dst: `/build/${t.filename}` }));
  kit.updateTemplates.mockReset();
  kit.addVitePlugin.mockReset();
  fsWatch.calls.length = 0;
});

describe("comvi.catalogs: the loader of a directory", () => {
  it("a default-namespace catalog → the loader returns the file's catalog", async () => {
    const root = project(CATALOGS);
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("uk", "default");

    expect(catalog).toEqual({ title: "Головна" });
  });

  it("a namespace's catalog in <namespace>/<locale>.json → the loader returns it", async () => {
    const root = project(CATALOGS);
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("en", "account");

    expect(catalog).toEqual({ title: "Account" });
  });

  it("a pair the directory does not have → the loader throws, naming it", async () => {
    const root = project(CATALOGS);
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const load = () => options(undefined).loader("uk", "account");

    expect(load).toThrow("[@comvi/nuxt] comvi.catalogs: no uk:account");
  });

  it("a locale named like an Object.prototype member → no catalog, not the prototype's", async () => {
    const root = project(CATALOGS);
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const load = () => options(undefined).loader("constructor", "default");

    expect(load).toThrow("comvi.catalogs: no constructor:default");
  });

  it("a custom fileTemplate → the files are read by it", async () => {
    const root = project({
      "locales/en/default.json": { title: "Home" },
      "locales/en/account.json": { title: "Account" },
    });
    await setup(root, {
      catalogs: { dir: "./locales", fileTemplate: "{languageTag}/{namespace}.json" },
    });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("en", "account");

    expect(catalog).toEqual({ title: "Account" });
  });
});

describe("comvi.catalogs with comvi.i18n.ts", () => {
  /** A project with the catalogs and an options file of `source`, found by the module. */
  async function withFactory(source: string) {
    const root = project({ ...CATALOGS, "app/comvi.i18n.mjs": source });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(root, "app")
        ? join(root, "app/comvi.i18n.mjs")
        : null,
    );
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    return evaluate(root);
  }

  it("the factory returns a loader → the factory's loader, not the directory's", async () => {
    const { options } = await withFactory(
      `export default () => ({ loader: async () => ({ title: "from the factory" }) });\n`,
    );

    const catalog = await options(undefined).loader("en", "default");

    expect(catalog).toEqual({ title: "from the factory" });
  });

  it("the factory returns no loader → the directory's loader, the factory's other options kept", async () => {
    const { options } = await withFactory(`export default () => ({ onError: () => "mine" });\n`);

    const result = options(undefined);

    expect(result.onError()).toBe("mine");
    expect(await result.loader("en", "default")).toEqual({ title: "Home" });
  });

  it("the factory's catalogs → keyed as cdn()'s fallback, each returning the catalog", async () => {
    const { options } = await withFactory(
      `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
    );

    const catalogs = options(undefined).onError();

    expect(Object.keys(catalogs).sort()).toEqual(["en:account", "en:default", "uk:default"]);
    expect(await catalogs["en:account"]()).toEqual({ title: "Account" });
  });

  it("the factory gets the request's event as its first argument", async () => {
    const { options } = await withFactory(
      `export default (event) => ({ onError: () => event });\n`,
    );

    const event = options({ path: "/uk" }).onError();

    expect(event).toEqual({ path: "/uk" });
  });
});

describe("without comvi.catalogs", () => {
  it("no options file → no loader", async () => {
    const root = project({});
    await setup(root, {});
    const { options } = await evaluate(root);

    const result = options(undefined);

    expect(result).toEqual({});
  });

  it("the factory's catalogs → empty", async () => {
    const root = project({
      "app/comvi.i18n.mjs": `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
    });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(root, "app")
        ? join(root, "app/comvi.i18n.mjs")
        : null,
    );
    await setup(root, {});
    const { options } = await evaluate(root);

    const catalogs = options(undefined).onError();

    expect(catalogs).toEqual({});
  });
});

describe("comvi.catalogs: build-time checks", () => {
  it("a directory that does not exist → a setup error naming it", async () => {
    const root = project({});

    const run = setup(root, { catalogs: { dir: "./i18n/nope" } });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/nope")} is not a directory`,
    );
  });

  it("no dir → a setup error", async () => {
    const root = project({});

    const run = setup(root, { catalogs: {} });

    await expect(run).rejects.toThrow(
      '[@comvi/nuxt] comvi.catalogs: must be { dir: "./locales", fileTemplate? }',
    );
  });

  it("a string instead of the object → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, { catalogs: "./i18n/locales" });

    await expect(run).rejects.toThrow(
      '[@comvi/nuxt] comvi.catalogs: must be { dir: "./locales", fileTemplate? }',
    );
  });

  it("an unknown key → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, { catalogs: { dir: "./i18n/locales", langDir: "x" } });

    await expect(run).rejects.toThrow(
      '[@comvi/nuxt] comvi.catalogs: must be { dir: "./locales", fileTemplate? }',
    );
  });

  it("<locale>.json beside default/<locale>.json → a setup error naming both", async () => {
    const root = project({ ...CATALOGS, "i18n/locales/default/en.json": { title: "Again" } });

    const run = setup(root, { catalogs: { dir: "./i18n/locales" } });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales/en.json")}: the same catalog as ${join(root, "i18n/locales/default/en.json")}`,
    );
  });

  it("a namespace in comvi.namespaces the directory does not have → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, {
      catalogs: { dir: "./i18n/locales" },
      namespaces: ["default", "acount"],
    });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.namespaces: acount not in ${join(root, "i18n/locales")}, which has account, default`,
    );
  });

  it("namespaces the directory has → no error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, {
      catalogs: { dir: "./i18n/locales" },
      namespaces: ["default", "account"],
    });

    await expect(run).resolves.toBeDefined();
  });

  it("an empty directory → a warning, the build goes on", async () => {
    const root = project({ "i18n/locales/README.md": "not a catalog" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await setup(root, { catalogs: { dir: "./i18n/locales" } });

    expect(warn).toHaveBeenCalledWith(
      `[@comvi/nuxt] comvi.catalogs: no catalogs in ${join(root, "i18n/locales")}`,
    );
  });

  it("Nitro's #comvi/options → the same module", async () => {
    const root = project(CATALOGS);
    const nuxt = await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const nitro: { virtual?: Record<string, () => string> } = {};

    for (const fn of nuxt.hooks["nitro:config"]!) fn(nitro);

    expect(nitro.virtual!["#comvi/options"]!()).toBe(contents());
  });
});

describe("comvi.catalogs in nuxt dev", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function dev(options: Record<string, unknown> = {}) {
    const root = project(CATALOGS);
    const nuxt = await setup(
      root,
      { catalogs: { dir: "./i18n/locales" }, ...options },
      nuxtAt(root, true),
    );
    const reload = vi.fn(async (_name: string) => {});
    for (const fn of nuxt.hooks["nitro:init"]!) fn({ hooks: { callHook: reload } });
    /** File events as Nuxt sends them, then the module's 100 ms wait. */
    const watch = async (...events: [string, string][]) => {
      for (const [event, file] of events)
        for (const fn of nuxt.hooks["builder:watch"]!) fn(event, file);
      await vi.advanceTimersByTimeAsync(100);
    };
    return { root, nuxt, watch, reload };
  }

  it("a catalog added → the options module is generated again, with it", async () => {
    const { root, watch } = await dev();
    writeFileSync(join(root, "i18n/locales/account/uk.json"), JSON.stringify({ title: "Кабінет" }));

    await watch(["add", join(root, "i18n/locales/account/uk.json")]);
    vi.useRealTimers();
    const { options } = await evaluate(root);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(kit.updateTemplates.mock.calls[0]![0].filter({ filename: "comvi.options.mjs" })).toBe(
      true,
    );
    expect(await options(undefined).loader("uk", "account")).toEqual({ title: "Кабінет" });
  });

  it("a catalog added → Nitro rebuilds, so its #comvi/options has it too", async () => {
    const { root, watch, reload } = await dev();
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");

    await watch(["add", join(root, "i18n/locales/de.json")]);

    expect(reload.mock.calls).toEqual([["rollup:reload"]]);
  });

  it("a catalog removed → generated again and Nitro rebuilds", async () => {
    const { root, watch, reload } = await dev();
    rmSync(join(root, "i18n/locales/uk.json"));

    await watch(["unlink", join(root, "i18n/locales/uk.json")]);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("files written over 50 ms (comvi pull) → one update, one Nitro rebuild", async () => {
    const { root, nuxt, reload } = await dev();
    const send = (file: string) => {
      mkdirSync(join(root, file, ".."), { recursive: true });
      writeFileSync(join(root, file), "{}");
      for (const fn of nuxt.hooks["builder:watch"]!) fn("add", join(root, file));
    };

    for (let i = 0; i < 5; i++) {
      send(`i18n/locales/ns${i}/en.json`);
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.advanceTimersByTimeAsync(100);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("an add event whose scan finds the same map → nothing generated", async () => {
    const { root, watch, reload } = await dev();

    await watch(["add", join(root, "i18n/locales/uk.json")]);

    expect(kit.updateTemplates).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("a catalog edited → nothing generated (the page has it in place)", async () => {
    const { root, watch, reload } = await dev();

    await watch(["change", join(root, "i18n/locales/uk.json")]);

    expect(kit.updateTemplates).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  /** The Vite plugin with a server and a page of it that is ready. */
  function vite(root: string) {
    vi.useRealTimers();
    const [plugin, options] = kit.addVitePlugin.mock.calls[0]!;
    const file = join(realpathSync(root), "i18n/locales/uk.json");
    const sent: unknown[] = [];
    const page = { send: (message: unknown) => sent.push(message) };
    const client = { moduleGraph: { onFileChange() {} } };
    const server = {
      ws: {
        clients: new Set([page]),
        on: (_event: string, listener: (age: number, from: unknown) => void) => listener(0, page),
      },
      environments: { client },
    };
    plugin.configureServer(server);
    const save = (text: string, timestamp = 1) => {
      writeFileSync(file, text);
      return plugin.hotUpdate.handler.call(
        { environment: client },
        { type: "update", file, timestamp, modules: [], server },
      );
    };
    const serve = (text: string) =>
      plugin.transform.call({ resolve: async () => null }, text, file, { ssr: true });
    /** The hook of Vite 5, which Vite 6 and later call too. */
    const saveVite5 = () => plugin.handleHotUpdate({ file, timestamp: 2, modules: [], server });
    return { options, sent, save, serve, saveVite5 };
  }

  it("a catalog edited → the new messages for the page", async () => {
    const { root } = await dev();
    const { options, sent, save, serve } = vite(root);
    await serve('{"hello":"Перший"}');

    expect(await save('{"hello":"Другий"}')).toEqual([]);

    expect(sent).toEqual([
      {
        type: "custom",
        event: "comvi:catalog",
        data: {
          pair: "uk:default",
          messages: { hello: "Другий" },
          sum: "20:2153101306",
          own: ["20:1246670248", "20:2153101306"],
          served: ["uk:default 20:2153101306"],
        },
      },
    ]);
    // `{ build: false }` drops the plugin from `nuxt dev` too before @nuxt/kit 4.7.
    expect(options).toBeUndefined();
  });

  it("Vite 6 and later call the hook of Vite 5 too → left to `hotUpdate`", async () => {
    const { root } = await dev();
    const { sent, saveVite5 } = vite(root);

    expect(await saveVite5()).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it.each([
    ["no types", undefined, 1],
    ["types from the same folder", { from: "./i18n/locales" }, 0],
    ["types from another folder", { from: "./i18n/other" }, 1],
    [
      "types with another file template",
      { from: "./i18n/locales", fileTemplate: "{locale}/{namespace}.json" },
      1,
    ],
  ])("a saved catalog that does not parse, %s → said once in all", async (_name, types, times) => {
    const { root } = await dev({ types });
    const { sent, save } = vite(root);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await save('{"hello":');

    expect(sent).toEqual([]);
    expect(error).toHaveBeenCalledTimes(times);
  });

  it("outside dev → no plugin for the page", async () => {
    const root = project(CATALOGS);

    await setup(root, { catalogs: { dir: "./i18n/locales" } }, nuxtAt(root));

    expect(kit.addVitePlugin).not.toHaveBeenCalled();
  });

  it("a file added elsewhere → nothing generated", async () => {
    const { root, watch } = await dev();
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");

    await watch(["add", join(root, "app/pages/index.vue")]);

    expect(kit.updateTemplates).not.toHaveBeenCalled();
  });

  it("a path relative to srcDir → read against srcDir", async () => {
    const { root, watch } = await dev();
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");

    await watch(["add", "../i18n/locales/de.json"]);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
  });

  it("a scan that fails (a duplicate added) → logged, no unhandled rejection", async () => {
    const { root, watch } = await dev();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mkdirSync(join(root, "i18n/locales/default"));
    writeFileSync(join(root, "i18n/locales/default/en.json"), "{}");

    await watch(["add", join(root, "i18n/locales/default/en.json")]);

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("the same catalog as") }),
    );
    expect(kit.updateTemplates).not.toHaveBeenCalled();
  });

  it("a directory outside srcDir → the module watches it, recursively", async () => {
    const { root } = await dev();

    const watched = fsWatch.calls.map(({ dir, options }) => [dir, options]);

    expect(watched).toEqual([[join(root, "i18n/locales"), { recursive: true }]]);
  });

  it("a directory outside srcDir, a catalog added (no event from Nuxt) → generated again and Nitro rebuilds", async () => {
    const { root, reload } = await dev();
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");

    fsWatch.calls[0]!.listener();
    await vi.advanceTimersByTimeAsync(100);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("an event from the module's watcher and from Nuxt for one file → one update", async () => {
    const { root, nuxt, reload } = await dev();
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");

    fsWatch.calls[0]!.listener();
    for (const fn of nuxt.hooks["builder:watch"]!) fn("add", join(root, "i18n/locales/de.json"));
    await vi.advanceTimersByTimeAsync(100);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("Nuxt closes → the module's watcher closed", async () => {
    const { nuxt } = await dev();

    for (const fn of nuxt.hooks["close"]!) fn();

    expect(fsWatch.calls[0]!.close).toHaveBeenCalledTimes(1);
  });

  it("a directory inside srcDir → Nuxt watches it already, no watcher of the module's", async () => {
    const root = project({ "app/locales/en.json": { title: "Home" } });

    await setup(root, { catalogs: { dir: "./app/locales" } }, nuxtAt(root, true));

    expect(fsWatch.calls).toEqual([]);
  });

  it("not nuxt dev → no watcher", async () => {
    const root = project(CATALOGS);

    await setup(root, { catalogs: { dir: "./i18n/locales" } });

    expect(fsWatch.calls).toEqual([]);
  });

  it("an update that fails (updateTemplates rejects) → logged, and the next event tries again", async () => {
    const { root, watch, reload } = await dev();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    kit.updateTemplates.mockImplementationOnce(() => {
      throw new Error("template write failed");
    });
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");
    await watch(["add", join(root, "i18n/locales/de.json")]);

    await watch(["add", join(root, "i18n/locales/de.json")]);

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ message: "template write failed" }),
    );
    expect(kit.updateTemplates).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a Nitro rebuild that fails → the next event tries again", async () => {
    const { root, watch, reload } = await dev();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reload.mockRejectedValueOnce(new Error("rollup failed"));
    writeFileSync(join(root, "i18n/locales/de.json"), "{}");
    await watch(["add", join(root, "i18n/locales/de.json")]);

    await watch(["add", join(root, "i18n/locales/de.json")]);

    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("isWithin: Windows paths", () => {
  it.each([
    ["C:\\app", "C:\\app\\i18n\\en.json", true],
    ["C:\\app", "C:\\app", true],
    ["C:\\app", "C:\\other\\en.json", false],
    ["C:\\app", "D:\\app\\en.json", false],
    ["C:\\app", "C:\\app..x\\en.json", false],
  ])("%s holds %s → %s", (dir, file, expected) => {
    const inside = isWithin(dir, file, path.win32);

    expect(inside).toBe(expected);
  });
});

describe("comvi.catalogs: keys, locales and file names", () => {
  /** A fetch that always fails, so cdn() answers from its fallback. */
  const down = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;

  it.each([["default" as const], [false as const], ["common" as const]])(
    "cdn() with root %s and the factory's catalogs as fallback → the bundled default catalog",
    async (root) => {
      const dir = project(CATALOGS);
      kit.findPath.mockImplementation(async (specifier, { cwd }) =>
        specifier === "./comvi.i18n" && cwd === join(dir, "app")
          ? join(dir, "app/comvi.i18n.mjs")
          : null,
      );
      mkdirSync(join(dir, "app"), { recursive: true });
      writeFileSync(
        join(dir, "app/comvi.i18n.mjs"),
        `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
      );
      await setup(dir, { catalogs: { dir: "./i18n/locales" } });
      const { options } = await evaluate(dir);
      const loader = cdn("https://cdn.example.com/i18n", {
        root,
        fetch: down,
        fallback: options(undefined).onError(),
      });

      const catalog = await loader("uk", "default", new AbortController().signal);

      expect(catalog).toEqual({ title: "Головна" });
    },
  );

  it('cdn() fallback with root "common" → the bundled catalog of namespace common', async () => {
    const dir = project({ ...CATALOGS, "i18n/locales/common/en.json": { a: "Common" } });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(dir, "app")
        ? join(dir, "app/comvi.i18n.mjs")
        : null,
    );
    mkdirSync(join(dir, "app"), { recursive: true });
    writeFileSync(
      join(dir, "app/comvi.i18n.mjs"),
      `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
    );
    await setup(dir, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(dir);
    const loader = cdn("https://cdn.example.com/i18n", {
      root: "common",
      fetch: down,
      fallback: options(undefined).onError(),
    });

    const catalog = await loader("en", "common", new AbortController().signal);

    expect(catalog).toEqual({ a: "Common" });
  });

  it("pt-br.json with the locale pt-BR → loaded under pt-BR", async () => {
    const root = project({ "i18n/locales/pt-br.json": { title: "Início" } });
    await setup(root, {
      locales: ["en", "pt-BR"],
      defaultLocale: "pt-BR",
      catalogs: { dir: "./i18n/locales" },
    });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("pt-BR", "default");

    expect(catalog).toEqual({ title: "Início" });
  });

  it("zh-Hant.json with the locales zh-Hant-TW and zh-hant → zh-Hant-TW renders it as its parent", async () => {
    const root = project({ "i18n/locales/zh-Hant.json": { title: "首頁" } });
    await setup(root, {
      locales: ["zh-Hant-TW", "zh-hant"],
      defaultLocale: "zh-Hant-TW",
      catalogs: { dir: "./i18n/locales" },
    });
    const { options } = await evaluate(root);
    const i18n = createI18n({
      locale: "zh-Hant-TW",
      timeZone: "UTC",
      loader: options(undefined).loader,
      onError: () => {},
    });

    await i18n.load("default");

    expect(i18n.t("title" as never)).toBe("首頁");
  });

  it("zh-Hant.json with the locales zh-Hant-TW and zh-hant → offline cdn() finds it under the parent core asks for", async () => {
    const root = project({ "i18n/locales/zh-Hant.json": { title: "首頁" } });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(root, "app")
        ? join(root, "app/comvi.i18n.mjs")
        : null,
    );
    mkdirSync(join(root, "app"), { recursive: true });
    writeFileSync(
      join(root, "app/comvi.i18n.mjs"),
      `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
    );
    await setup(root, {
      locales: ["zh-Hant-TW", "zh-hant"],
      defaultLocale: "zh-Hant-TW",
      catalogs: { dir: "./i18n/locales" },
    });
    const { options } = await evaluate(root);
    const catalogs = options(undefined).onError();
    const i18n = createI18n({
      locale: "zh-Hant-TW",
      timeZone: "UTC",
      loader: cdn("https://cdn.example.com/i18n", { fetch: down, fallback: catalogs }),
      onError: () => {},
    });

    await i18n.load("default");

    expect(Object.keys(catalogs).sort()).toEqual(["zh-Hant:default", "zh-hant:default"]);
    expect(i18n.t("title" as never)).toBe("首頁");
  });

  it("iw.json beside he.json, both configured → each locale its own file, no setup error", async () => {
    const root = project({
      "i18n/locales/iw.json": { title: "iw" },
      "i18n/locales/he.json": { title: "he" },
    });
    await setup(root, {
      locales: ["iw", "he"],
      defaultLocale: "he",
      catalogs: { dir: "./i18n/locales" },
    });
    const { options } = await evaluate(root);

    const loader = options(undefined).loader;

    expect(await loader("iw", "default")).toEqual({ title: "iw" });
    expect(await loader("he", "default")).toEqual({ title: "he" });
  });

  it("pt-br.json beside pt-BR.json → a setup error naming both", async () => {
    const root = project({
      "i18n/locales/pt-br.json": {},
      "i18n/locales/account/en.json": {},
      "i18n/locales/pt_BR.json": {},
    });

    const run = setup(root, {
      locales: ["pt-BR"],
      defaultLocale: "pt-BR",
      catalogs: { dir: "./i18n/locales" },
    });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales/pt_BR.json")}: the same catalog as ${join(root, "i18n/locales/pt-br.json")}`,
    );
  });

  it("zh-hant.json beside zh_Hant.json, a locale not configured → a setup error naming both", async () => {
    const root = project({
      "i18n/locales/en.json": {},
      "i18n/locales/zh-hant.json": {},
      "i18n/locales/zh_Hant.json": {},
    });

    const run = setup(root, {
      locales: ["en", "zh-Hant-TW"],
      defaultLocale: "en",
      catalogs: { dir: "./i18n/locales" },
    });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales/zh_Hant.json")}: the same catalog as ${join(root, "i18n/locales/zh-hant.json")}`,
    );
  });

  it("a locale file named __proto__.json → valid code, the catalog under its own key", async () => {
    const root = project({ ...CATALOGS, "i18n/locales/__proto__.json": { title: "Proto" } });
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("__proto__", "default");

    expect(catalog).toEqual({ title: "Proto" });
  });

  it("the generated map → frozen", async () => {
    const root = project({
      ...CATALOGS,
      "app/comvi.i18n.mjs": `export default (event, { catalogs }) => ({ onError: () => catalogs });\n`,
    });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(root, "app")
        ? join(root, "app/comvi.i18n.mjs")
        : null,
    );
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const catalogs = options(undefined).onError();

    expect(Object.isFrozen(catalogs)).toBe(true);
  });

  it("a factory that returns nothing → the directory's loader", async () => {
    const root = project({
      ...CATALOGS,
      "app/comvi.i18n.mjs": `export default () => undefined;\n`,
    });
    kit.findPath.mockImplementation(async (specifier, { cwd }) =>
      specifier === "./comvi.i18n" && cwd === join(root, "app")
        ? join(root, "app/comvi.i18n.mjs")
        : null,
    );
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("en", "default");

    expect(catalog).toEqual({ title: "Home" });
  });

  it("a namespace directory named with ':' → a setup error", async () => {
    const root = project({ ...CATALOGS, "i18n/locales/a:b/en.json": {} });

    const run = setup(root, { catalogs: { dir: "./i18n/locales" } });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales/a:b/en.json")}: "#", "?" or ":"`,
    );
  });

  it("a locale file named with ':' → a setup error", async () => {
    const root = project({ ...CATALOGS, "i18n/locales/en:x.json": {} });

    const run = setup(root, { catalogs: { dir: "./i18n/locales" } });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales/en:x.json")}: "#", "?" or ":"`,
    );
  });

  it.each([["#"], ["?"]])("a directory named with %s → a setup error", async (char) => {
    const root = project({ [`i18n/lo${char}cales/en.json`]: {} });

    const run = setup(root, { catalogs: { dir: `./i18n/lo${char}cales` } });

    await expect(run).rejects.toThrow(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, `i18n/lo${char}cales/en.json`)}: "#", "?" or ":"`,
    );
  });

  it("a directory named with a space and quotes → loads", async () => {
    const root = project({ [`i18n/my "loc's"/en.json`]: { title: "Spaced" } });
    await setup(root, { catalogs: { dir: `./i18n/my "loc's"` } });
    const { options } = await evaluate(root);

    const catalog = await options(undefined).loader("en", "default");

    expect(catalog).toEqual({ title: "Spaced" });
  });

  it("an unreadable subdirectory → a setup error, not a smaller map", async () => {
    const root = project(CATALOGS);
    const { chmodSync } = await import("node:fs");
    chmodSync(join(root, "i18n/locales/account"), 0o000);

    const run = setup(root, { catalogs: { dir: "./i18n/locales" } });

    await expect(run).rejects.toThrow(/comvi\.catalogs: EACCES/);
    chmodSync(join(root, "i18n/locales/account"), 0o755);
  });

  it("nuxt prepare without the directory → a warning and an empty map", async () => {
    const root = project({});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await setup(root, { catalogs: { dir: "./i18n/locales" } }, nuxtAt(root, false, true));
    const { options } = await evaluate(root);

    const load = () => options(undefined).loader("en", "default");

    expect(warn).toHaveBeenCalledWith(
      `[@comvi/nuxt] comvi.catalogs: ${join(root, "i18n/locales")} is not a directory`,
    );
    expect(load).toThrow("comvi.catalogs: no en:default");
  });
});
