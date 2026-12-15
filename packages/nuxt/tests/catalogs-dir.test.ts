// @vitest-environment node
/**
 * `comvi.catalogs`: the module builds the catalog map of a directory into the generated options
 * module (`#build/comvi.options`, Nitro's `#comvi/options`). The module is evaluated as Nuxt
 * would bundle it: written to a file and imported, its catalogs real JSON files.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Template = { filename: string; getContents: () => string };

const kit = {
  findPath: vi.fn<(specifier: string, options: { cwd: string }) => Promise<string | null>>(),
  addTemplate: vi.fn<(template: Template) => { filename: string; dst: string }>(),
  updateTemplates: vi.fn<(options: { filter: (t: { filename: string }) => boolean }) => void>(),
};

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (id: string) => `/resolved/${id}` }),
  findPath: (specifier: string, options: { cwd: string }) => kit.findPath(specifier, options),
  addPlugin: () => {},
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

function nuxtAt(root: string, dev = false) {
  const hooks: Record<string, ((...args: any[]) => unknown)[]> = {};
  return {
    hooks,
    hook: (name: string, fn: (...args: any[]) => unknown) => (hooks[name] ??= []).push(fn),
    options: {
      dev,
      runtimeConfig: { public: {} },
      srcDir: join(root, "app"),
      rootDir: root,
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

    expect(load).toThrow("[@comvi/nuxt] No catalog for uk/account in `comvi.catalogs.dir`.");
  });

  it("a locale named like an Object.prototype member → no catalog, not the prototype's", async () => {
    const root = project(CATALOGS);
    await setup(root, { catalogs: { dir: "./i18n/locales" } });
    const { options } = await evaluate(root);

    const load = () => options(undefined).loader("constructor", "default");

    expect(load).toThrow("No catalog for constructor/default");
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

    expect(Object.keys(catalogs).sort()).toEqual(["en", "en:account", "uk"]);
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
      `[@comvi/nuxt] \`comvi.catalogs.dir\` "./i18n/nope" is not a directory (resolved to ${join(root, "i18n/nope")}).`,
    );
  });

  it("no dir → a setup error", async () => {
    const root = project({});

    const run = setup(root, { catalogs: {} });

    await expect(run).rejects.toThrow(
      '[@comvi/nuxt] `comvi.catalogs.dir` must name the catalogs directory, e.g. "./i18n/locales"',
    );
  });

  it("a string instead of the object → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, { catalogs: "./i18n/locales" });

    await expect(run).rejects.toThrow(
      '[@comvi/nuxt] `comvi.catalogs` must be an object, e.g. { dir: "./i18n/locales" }',
    );
  });

  it("an unknown key → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, { catalogs: { dir: "./i18n/locales", langDir: "x" } });

    await expect(run).rejects.toThrow("[@comvi/nuxt] `comvi.catalogs.langDir` is not an option.");
  });

  it("<locale>.json beside default/<locale>.json → a setup error naming both", async () => {
    const root = project({ ...CATALOGS, "i18n/locales/default/en.json": { title: "Again" } });

    const run = setup(root, { catalogs: { dir: "./i18n/locales" } });

    await expect(run).rejects.toThrow(
      `two catalogs of namespace "default", locale "en": ${join(root, "i18n/locales/default/en.json")} and ${join(root, "i18n/locales/en.json")}. Keep one.`,
    );
  });

  it("a namespace in comvi.namespaces the directory does not have → a setup error", async () => {
    const root = project(CATALOGS);

    const run = setup(root, {
      catalogs: { dir: "./i18n/locales" },
      namespaces: ["default", "acount"],
    });

    await expect(run).rejects.toThrow(
      '`comvi.namespaces` names "acount", which the catalogs in ./i18n/locales (`comvi.catalogs.dir`) do not have; they have: account, default.',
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
      `[@comvi/nuxt] \`comvi.catalogs.dir\` has no catalogs (${join(root, "i18n/locales")}): expected <locale>.json or <namespace>/<locale>.json.`,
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
  async function dev() {
    const root = project(CATALOGS);
    const nuxt = await setup(root, { catalogs: { dir: "./i18n/locales" } }, nuxtAt(root, true));
    const reload = vi.fn(async (_name: string) => {});
    for (const fn of nuxt.hooks["nitro:init"]!) fn({ hooks: { callHook: reload } });
    const watch = async (event: string, path: string) => {
      for (const fn of nuxt.hooks["builder:watch"]!) await fn(event, path);
    };
    return { root, nuxt, watch, reload };
  }

  it("a catalog added → the options module is generated again, with it", async () => {
    const { root, watch } = await dev();
    writeFileSync(join(root, "i18n/locales/account/uk.json"), JSON.stringify({ title: "Кабінет" }));

    await watch("add", join(root, "i18n/locales/account/uk.json"));
    const { options } = await evaluate(root);

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
    expect(kit.updateTemplates.mock.calls[0]![0].filter({ filename: "comvi.options.mjs" })).toBe(
      true,
    );
    expect(await options(undefined).loader("uk", "account")).toEqual({ title: "Кабінет" });
  });

  it("a catalog added → Nitro rebuilds, so its #comvi/options has it too", async () => {
    const { root, watch, reload } = await dev();

    await watch("add", join(root, "i18n/locales/de.json"));

    expect(reload.mock.calls).toEqual([["rollup:reload"]]);
  });

  it("a catalog edited → no Nitro rebuild from the module", async () => {
    const { root, watch, reload } = await dev();

    await watch("change", join(root, "i18n/locales/uk.json"));

    expect(reload).not.toHaveBeenCalled();
  });

  it("a catalog removed → the options module is generated again", async () => {
    const { root, watch } = await dev();

    await watch("unlink", join(root, "i18n/locales/uk.json"));

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
  });

  it("a catalog edited → nothing generated (Vite updates the import)", async () => {
    const { root, watch } = await dev();

    await watch("change", join(root, "i18n/locales/uk.json"));

    expect(kit.updateTemplates).not.toHaveBeenCalled();
  });

  it("a file added elsewhere → nothing generated", async () => {
    const { root, watch } = await dev();

    await watch("add", join(root, "app/pages/index.vue"));

    expect(kit.updateTemplates).not.toHaveBeenCalled();
  });

  it("a path relative to srcDir → read against srcDir", async () => {
    const { watch } = await dev();

    await watch("add", "../i18n/locales/de.json");

    expect(kit.updateTemplates).toHaveBeenCalledTimes(1);
  });

  it("a directory outside srcDir → added to Nuxt's watched paths", async () => {
    const { root, nuxt } = await dev();

    const watched = nuxt.options.watch;

    expect(watched).toEqual([join(root, "i18n/locales")]);
  });

  it("a directory inside srcDir → Nuxt watches it already, nothing added", async () => {
    const root = project({ "app/locales/en.json": { title: "Home" } });

    const nuxt = await setup(root, { catalogs: { dir: "./app/locales" } }, nuxtAt(root, true));

    expect(nuxt.options.watch).toEqual([]);
  });
});
