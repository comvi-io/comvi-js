/**
 * The plugin over a real Vite (`build()` and a dev server in middleware mode) and real
 * files: it writes what the typegen Node API writes, generates once per build and fails it
 * on an error, and in dev follows the catalogs until the server closes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  build,
  createServer,
  defaultExternalConditions,
  resolveConfig,
  type InlineConfig,
  type Plugin,
  type ViteDevServer,
} from "vite";
import { generate, serializeWireSchema, LocalSource } from "@comvi/typegen";
import { comviTypes, type ComviTypesOptions } from "../src";

const require = createRequire(import.meta.url);
const roots: string[] = [];
const servers: ViteDevServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const CATALOGS: Record<string, unknown> = {
  "en.json": { hello: "Hi {name}", terms: "Read the <link>terms</link>", title: "Title" },
  "de.json": { hello: "Hallo {name}", terms: "Lies die <link>AGB</link>", title: "Titel" },
  "shop/en.json": { "cart.items": "{count, plural, one {# item} other {# items}}" },
};

/** A Vite app: package.json declaring @comvi/react, an entry, catalogs under src/locales. */
function app(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "comvi-vite-plugin-")));
  roots.push(root);
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ name: "app", dependencies: { "@comvi/react": "^0.8.0" } }),
  );
  fs.writeFileSync(path.join(root, "main.js"), "export const x = 1;\n");
  for (const [rel, catalog] of Object.entries(CATALOGS)) write(root, rel, catalog);
  return root;
}

function write(root: string, rel: string, content: unknown): void {
  const file = path.join(root, "src/locales", rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
}

const OUT = "src/types/i18n.d.ts";
const read = (root: string) => fs.readFileSync(path.join(root, OUT), "utf8");
const PLUGIN: ComviTypesOptions = { from: "./src/locales", sourceLocale: "en" };

async function viteBuild(root: string, options: ComviTypesOptions = PLUGIN): Promise<void> {
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [comviTypes(options)],
    build: { write: false, lib: { entry: "main.js", formats: ["es"], fileName: "main" } },
  });
}

async function devServer(root: string, options: ComviTypesOptions = PLUGIN) {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [comviTypes(options)],
    server: { middlewareMode: true, ws: false, watch: null },
  });
  servers.push(server);
  return server;
}

describe("vite build", () => {
  it("writes exactly the bytes generate() writes for the same catalogs", async () => {
    const root = app();
    await viteBuild(root);

    const api = await generate({
      from: "src/locales",
      out: "api.d.ts",
      root,
      sourceLocale: "en",
      onMessage: () => {},
    });
    expect(read(root)).toBe(api.content);
    expect(api.content).toContain("declare module '@comvi/react'");
    expect(api.content).toContain('"terms": { "link": Tag };');
  });

  it("reads a wire schema file and writes the same bytes as from the directory", async () => {
    const root = app();
    const source = new LocalSource({ dir: path.join(root, "src/locales"), sourceLocale: "en" });
    source.refresh();
    fs.mkdirSync(path.join(root, ".comvi"));
    fs.writeFileSync(
      path.join(root, ".comvi/schema.json"),
      serializeWireSchema(source.schema().schema),
    );
    await viteBuild(root, { from: ".comvi/schema.json", out: "from-schema.d.ts" });
    await viteBuild(root);

    expect(fs.readFileSync(path.join(root, "from-schema.d.ts"), "utf8")).toBe(read(root));
  });

  it("honours out and augment; every param is required", async () => {
    const root = app();
    await viteBuild(root, { ...PLUGIN, out: "comvi.d.ts", augment: "@acme/i18n" });

    const written = fs.readFileSync(path.join(root, "comvi.d.ts"), "utf8");
    expect(written).toContain("declare module '@acme/i18n'");
    expect(written).toContain('"hello": { "name": string | number };');
  });

  it("the removed `defaultParams` option is a type error and makes nothing optional (owner decision 2026-11-11)", async () => {
    const root = app();
    // @ts-expect-error `defaultParams` is no longer an option
    await viteBuild(root, { ...PLUGIN, out: "comvi.d.ts", defaultParams: ["name"] });

    const written = fs.readFileSync(path.join(root, "comvi.d.ts"), "utf8");
    expect(written).toContain('"hello": { "name": string | number };');
  });

  it("fails the build on broken JSON, names the file, and keeps the old declaration", async () => {
    const root = app();
    await viteBuild(root);
    const before = read(root);
    write(root, "shop/en.json", '{ "cart.items": ');

    await expect(viteBuild(root)).rejects.toThrow(
      /\[@comvi\/vite-plugin\] Cannot generate src\/types\/i18n\.d\.ts: .*shop\/en\.json: invalid JSON/,
    );
    expect(read(root)).toBe(before);
  });

  it("reads the catalogs through fileTemplate", async () => {
    const root = app();
    const dir = path.join(root, "src/i18n");
    for (const [rel, catalog] of Object.entries({
      "en/shop.json": { "cart.title": "Cart of {name}" },
      "de/shop.json": { "cart.title": "Warenkorb von {name}" },
    })) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), JSON.stringify(catalog));
    }
    await viteBuild(root, {
      from: "./src/i18n",
      sourceLocale: "en",
      fileTemplate: "{languageTag}/{namespace}.json",
    });

    const written = read(root);
    expect(written).toContain('"shop": {');
    expect(written).toContain('"cart.title": { "name": string | number };');
  });

  it("does not rewrite an unchanged declaration (same inode, same mtime)", async () => {
    const root = app();
    await viteBuild(root);
    const before = fs.statSync(path.join(root, OUT));
    await viteBuild(root);
    const after = fs.statSync(path.join(root, OUT));
    expect([after.ino, after.mtimeMs]).toEqual([before.ino, before.mtimeMs]);
  });

  it("refuses a missing `from` when the config is read, naming the option", () => {
    expect(() => comviTypes({} as ComviTypesOptions)).toThrow(
      "[@comvi/vite-plugin] `from` must name the catalogs directory",
    );
  });
});

// File-system events can lag under load: generous waits, no timing asserted.
describe("vite dev", { timeout: 60_000 }, () => {
  const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 25 });
  // These tests run under Vitest themselves: a plain `vite dev` has no VITEST.
  beforeEach(() => vi.stubEnv("VITEST", undefined));

  it("reports one key in one namespace in the singular", async () => {
    const root = app();
    fs.rmSync(path.join(root, "src/locales"), { recursive: true });
    write(root, "en.json", { only: "One" });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await devServer(root);
    await until(() => expect(read(root)).toContain('"only": never;'));

    await until(() =>
      expect(info).toHaveBeenCalledWith(
        "[@comvi/vite-plugin] wrote src/types/i18n.d.ts (1 key, 1 namespace)",
      ),
    );
  });

  it("generates on start, follows a new key, and stops when the server closes", async () => {
    const root = app();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const server = await devServer(root);
    await until(() => expect(read(root)).toContain('"title": never;'));

    write(root, "en.json", { ...(CATALOGS["en.json"] as object), added: "{fresh}" });
    await until(() => expect(read(root)).toContain('"added": { "fresh": string | number };'));
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^\[@comvi\/vite-plugin\] wrote /));

    await server.close();
    servers.splice(servers.indexOf(server), 1);
    const afterClose = info.mock.calls.length;
    write(root, "en.json", { ...(CATALOGS["en.json"] as object), late: "x" });
    // A second server becomes the writer at once (the closed one let the file go: no "already
    // generated by another watcher") and writes the change; a watcher still alive would hold
    // the file and keep the second one waiting.
    await devServer(root);
    await until(() => expect(read(root)).toContain('"late": never;'));
    const since = info.mock.calls.slice(afterClose).map(([line]) => String(line));
    expect(since.filter((line) => line.includes("already generated by another watcher"))).toEqual(
      [],
    );
    expect(since.filter((line) => line.includes("] wrote "))).toHaveLength(1);
  });

  it("broken JSON in dev: one error, the file stays, the server keeps running", async () => {
    const root = app();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    await devServer(root);
    await until(() => expect(read(root)).toContain('"title": never;'));
    const before = read(root);

    write(root, "de.json", "{ broken");
    await until(() => expect(error).toHaveBeenCalledTimes(1));
    expect(error.mock.calls[0][0]).toMatch(
      /^\[@comvi\/vite-plugin\] .*de\.json: invalid JSON .*src\/types\/i18n\.d\.ts is kept as it was$/,
    );
    expect(read(root)).toBe(before);

    write(root, "de.json", { hello: "Hallo {name}", fixed: "x" });
    await until(() => expect(read(root)).toContain('"fixed": never;'));
  });

  it("a catalog already broken when the server starts: one error, no file, the server runs", async () => {
    const root = app();
    write(root, "en.json", "{ broken");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});

    const server = await devServer(root);
    await until(() => expect(error).toHaveBeenCalledTimes(1));
    expect(error.mock.calls[0][0]).toMatch(/^\[@comvi\/vite-plugin\] .*en\.json: invalid JSON/);
    expect(fs.existsSync(path.join(root, OUT))).toBe(false);

    // Still serving, still following the catalogs: the fix is picked up.
    expect((await server.transformRequest("/main.js"))?.code).toContain("x = 1");
    write(root, "en.json", CATALOGS["en.json"]);
    await until(() => expect(read(root)).toContain('"title": never;'));
  });

  it("two dev servers of one app: one writes, the other waits", async () => {
    const root = app();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await devServer(root);
    await until(() => expect(read(root)).toContain('"title": never;'));
    await devServer(root);
    await until(() =>
      expect(info).toHaveBeenCalledWith(
        "[@comvi/vite-plugin] src/types/i18n.d.ts is already generated by another watcher; this one takes over when it stops",
      ),
    );

    write(root, "en.json", { ...(CATALOGS["en.json"] as object), one: "x" });
    await until(() => expect(read(root)).toContain('"one": never;'));
    await new Promise((r) => setTimeout(r, 400));
    const wrote = info.mock.calls.filter(([line]) => String(line).includes("] wrote "));
    // The first generation and the change: two writes, by one server.
    expect(wrote).toHaveLength(2);
  });
});

describe("under Vitest (it merges vite.config and starts a server)", { timeout: 60_000 }, () => {
  const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 25 });
  const ALREADY =
    "[@comvi/vite-plugin] src/types/i18n.d.ts is already generated by another watcher; this one takes over when it stops";

  it("writes the declaration while the server starts, and says it is not watched", async () => {
    const root = app();
    vi.stubEnv("VITEST", "true");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await devServer(root);
    expect(info).toHaveBeenCalledWith(
      "[@comvi/vite-plugin] under Vitest: src/types/i18n.d.ts is written once, not watched",
    );
    const api = await generate({
      from: "src/locales",
      out: "api.d.ts",
      root,
      sourceLocale: "en",
      onMessage: () => {},
    });
    expect(read(root)).toBe(api.content);
  });

  it("a plain `vite dev` does not say so", async () => {
    const root = app();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("VITEST", undefined);
    await devServer(root);
    await until(() => expect(read(root)).toContain('"title": never;'));
    expect(info.mock.calls.filter(([line]) => String(line).includes("under Vitest"))).toEqual([]);
  });

  it("starts no watcher: beside a running `vite dev` it does not wait for the file", async () => {
    const root = app();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("VITEST", undefined);
    await devServer(root);
    await until(() => expect(read(root)).toContain('"title": never;'));
    vi.stubEnv("VITEST", "true");
    await devServer(root);
    expect(info).not.toHaveBeenCalledWith(ALREADY);
  });

  it("holds no watcher: a `vite dev` started after it writes at once", async () => {
    const root = app();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("VITEST", "true");
    await devServer(root);
    vi.stubEnv("VITEST", undefined);
    write(root, "en.json", { ...(CATALOGS["en.json"] as object), later: "x" });
    await devServer(root);
    await until(() => expect(read(root)).toContain('"later": never;'));
    expect(info).not.toHaveBeenCalledWith(ALREADY);
  });

  it("fails on a broken catalog, naming the file, as a build does", async () => {
    const root = app();
    write(root, "en.json", "{ broken");
    vi.stubEnv("VITEST", "true");
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(devServer(root)).rejects.toThrow(
      /^\[@comvi\/vite-plugin\] Cannot generate src\/types\/i18n\.d\.ts: .*en\.json/,
    );
  });
});

/**
 * A package with a development and a production build, as `@comvi/core` ships them, installed in
 * the app's node_modules: a server render loads it as an external package.
 */
function dual(root: string, name = "dual"): void {
  const dir = path.join(root, "node_modules", name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name,
      type: "module",
      exports: { ".": { development: "./dev.js", default: "./prod.js" } },
    }),
  );
  fs.writeFileSync(path.join(dir, "dev.js"), 'export const build = "development";\n');
  fs.writeFileSync(path.join(dir, "prod.js"), 'export const build = "production";\n');
  fs.writeFileSync(
    path.join(root, `${name.replace("/", "-")}.js`),
    `export { build } from "${name}";\n`,
  );
}

async function server(root: string, extra: InlineConfig = {}, plugin = true) {
  const s = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: plugin ? [comviTypes(PLUGIN)] : [],
    server: { middlewareMode: true, ws: false, watch: null },
    ...extra,
  });
  servers.push(s);
  return s;
}

describe(
  "vite dev: a server render loads the development build of an external package",
  {
    timeout: 60_000,
  },
  () => {
    // These tests run under Vitest themselves: a plain `vite dev` (and the probe's Node) has no
    // VITEST.
    beforeEach(() => vi.stubEnv("VITEST", undefined));

    it("without the plugin Vite loads the production build; with it, the development one", async () => {
      const root = app();
      dual(root);
      vi.spyOn(console, "info").mockImplementation(() => {});
      const bare = await server(root, {}, false);
      expect((await bare.ssrLoadModule("/dual.js")).build).toBe("production");
      await bare.close();

      const withPlugin = await server(root);
      expect((await withPlugin.ssrLoadModule("/dual.js")).build).toBe("development");
      expect(withPlugin.environments.ssr.config.resolve.externalConditions).toEqual([
        "development",
        ...defaultExternalConditions,
      ]);
      expect(withPlugin.environments.client.config.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
    });

    it("a Comvi package is processed by Vite, not left to Node, so any server runner gets its development build", async () => {
      const root = app();
      dual(root, "@comvi/dual");
      vi.spyOn(console, "info").mockImplementation(() => {});
      const dev = path.join(root, "node_modules/@comvi/dual/dev.js");
      const bare = await server(root, {}, false);
      await bare.ssrLoadModule("/@comvi-dual.js");
      expect(bare.environments.ssr.moduleGraph.getModuleById(dev)).toBeUndefined();
      await bare.close();

      const withPlugin = await server(root);
      expect((await withPlugin.ssrLoadModule("/@comvi-dual.js")).build).toBe("development");
      expect(withPlugin.environments.ssr.moduleGraph.getModuleById(dev)).toBeDefined();
    });

    it("keeps the conditions an app or a framework set, and adds development once", async () => {
      const root = app();
      vi.spyOn(console, "info").mockImplementation(() => {});
      const custom = await server(root, {
        ssr: { resolve: { externalConditions: ["solid", "node"] } },
      });
      expect(custom.environments.ssr.config.resolve.externalConditions).toEqual([
        "solid",
        "node",
        "development",
      ]);
      const already = await server(root, {
        ssr: { resolve: { externalConditions: ["development", "node"] } },
      });
      expect(already.environments.ssr.config.resolve.externalConditions).toEqual([
        "development",
        "node",
      ]);
    });

    it("a Comvi package processed by Vite gets its development build under the app's own conditions too, which it keeps", async () => {
      const root = app();
      dual(root, "@comvi/dual");
      vi.spyOn(console, "info").mockImplementation(() => {});
      const custom = await server(root, { ssr: { resolve: { conditions: ["node", "custom"] } } });
      expect((await custom.ssrLoadModule("/@comvi-dual.js")).build).toBe("development");
      expect(custom.environments.ssr.config.resolve.conditions).toEqual([
        "node",
        "custom",
        "development",
      ]);
      await custom.close();

      // Vite's own server conditions already have it in dev (`development|production`).
      const own = await server(root);
      expect((await own.ssrLoadModule("/@comvi-dual.js")).build).toBe("development");
      expect(own.environments.ssr.config.resolve.conditions).not.toContain("development");
    });

    it("vite dev --mode production: the server's conditions are Vite's own", async () => {
      const root = app();
      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [comviTypes(PLUGIN)],
          environments: { ssr: {} },
        },
        "serve",
        "production",
        "production",
      );
      expect(config.environments.ssr.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
      expect(config.environments.ssr.resolve.noExternal).toEqual([]);
    });

    it("NODE_ENV=production vite dev (mode development): the server's conditions are Vite's own", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const root = app();
      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [comviTypes(PLUGIN)],
          environments: { ssr: {} },
        },
        "serve",
      );
      expect(config.mode).toBe("development");
      expect(config.isProduction).toBe(true);
      expect(config.environments.ssr.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
      expect(config.environments.ssr.resolve.noExternal).toEqual([]);
      expect(config.environments.ssr.resolve.conditions).not.toContain("development");
    });

    it("under Vitest: the server's conditions are Vite's own", async () => {
      vi.stubEnv("VITEST", "true");
      const root = app();
      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [comviTypes(PLUGIN)],
          environments: { ssr: {} },
        },
        "serve",
      );
      expect(config.environments.ssr.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
      expect(config.environments.ssr.resolve.noExternal).toEqual([]);
    });

    it("conditions that name production are left as they are", async () => {
      const root = app();
      vi.spyOn(console, "info").mockImplementation(() => {});
      const external = await server(root, {
        ssr: { resolve: { externalConditions: ["production", "node"] } },
      });
      expect(external.environments.ssr.config.resolve.externalConditions).toEqual([
        "production",
        "node",
      ]);
      expect(external.environments.ssr.config.resolve.noExternal).toEqual([]);
      await external.close();
      const own = await server(root, { ssr: { resolve: { conditions: ["production", "node"] } } });
      expect(own.environments.ssr.config.resolve.conditions).toEqual(["production", "node"]);
      expect(own.environments.ssr.config.resolve.noExternal).toEqual([]);
    });

    it("vite build: the server's external conditions are Vite's own", async () => {
      const root = app();
      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [comviTypes(PLUGIN)],
          environments: { ssr: {} },
        },
        "build",
      );
      expect(config.environments.ssr.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
      expect(config.environments.ssr.resolve.noExternal).toEqual([]);
    });

    it("vite preview: the server's conditions are Vite's own", async () => {
      const root = app();
      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [comviTypes(PLUGIN)],
          environments: { ssr: {} },
        },
        "serve",
        "production",
        "production",
        true,
      );
      expect(config.environments.ssr.resolve.externalConditions).toEqual([
        ...defaultExternalConditions,
      ]);
      expect(config.environments.ssr.resolve.noExternal).toEqual([]);
    });

    it("the same development build whichever plugin comes first, a framework's that lists the package as external or this one", async () => {
      const root = app();
      dual(root, "@comvi/dual");
      vi.spyOn(console, "info").mockImplementation(() => {});
      // What vite-plugin-svelte does in dev: enforce and config hook both "pre", the core of a
      // binding listed in `ssr.external`.
      const framework: Plugin = {
        name: "framework",
        enforce: "pre",
        config: { order: "pre", handler: () => ({ ssr: { external: ["@comvi/dual"] } }) },
      };
      for (const plugins of [
        [framework, comviTypes(PLUGIN)],
        [comviTypes(PLUGIN), framework],
      ]) {
        const s = await server(root, { plugins });
        expect((await s.ssrLoadModule("/@comvi-dual.js")).build).toBe("development");
        await s.close();
      }
    });
  },
);

/**
 * The built `@comvi/core` installed in the app, and `wrapper`, a package of the app's (a design
 * system, say) that creates the instance and is left to Node, which resolves its `@comvi/core`
 * without `development`. The app reads that instance with the core Vite processed.
 */
function wrapped(root: string): void {
  // Its `exports` list no `./package.json`: from the entry up to the package.
  const core = path.resolve(path.dirname(require.resolve("@comvi/core")), "..");
  const into = path.join(root, "node_modules/@comvi/core");
  fs.mkdirSync(into, { recursive: true });
  fs.copyFileSync(path.join(core, "package.json"), path.join(into, "package.json"));
  fs.cpSync(path.join(core, "dist"), path.join(into, "dist"), { recursive: true });
  const wrapper = path.join(root, "node_modules/wrapper");
  fs.mkdirSync(wrapper, { recursive: true });
  fs.writeFileSync(
    path.join(wrapper, "package.json"),
    JSON.stringify({ name: "wrapper", type: "module", exports: "./index.js" }),
  );
  fs.writeFileSync(
    path.join(wrapper, "index.js"),
    'import { createI18n } from "@comvi/core";\nexport const make = () => createI18n({ locale: "en", timeZone: "UTC" });\n',
  );
  fs.writeFileSync(
    path.join(root, "two.js"),
    [
      'import { make } from "wrapper";',
      'import { handover } from "@comvi/core/ssr";',
      "export const run = () => {",
      "  try {",
      "    handover(make());",
      '    return "one copy";',
      "  } catch (error) {",
      "    return error.message;",
      "  }",
      "};",
      "",
    ].join("\n"),
  );
}

/**
 * `two.js` of `wrapped()` under a dev server with the BUILT plugin, in a Node process of its own:
 * inside Vitest the module runner's native imports go through Vitest's loader and land in two
 * copies even without the plugin. Returns what `run()` said.
 */
function twoCopies(
  root: string,
  config: object,
  plugin = true,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const vite = pathToFileURL(require.resolve("vite")).href;
  const dist = pathToFileURL(path.resolve(import.meta.dirname, "../dist/index.js")).href;
  if (!fs.existsSync(new URL(dist))) throw new Error(`${dist} is missing: run pnpm build first`);
  fs.writeFileSync(
    path.join(root, "probe.mjs"),
    `import { createServer } from ${JSON.stringify(vite)};
import { comviTypes } from ${JSON.stringify(dist)};
const s = await createServer({
  ...${JSON.stringify(config)},
  root: process.cwd(),
  configFile: false,
  logLevel: "silent",
  plugins: ${plugin} ? [comviTypes({ from: "./src/locales", sourceLocale: "en" })] : [],
  server: { middlewareMode: true, ws: false, watch: null },
});
console.log(JSON.stringify((await s.ssrLoadModule("/two.js")).run()));
await s.close();
`,
  );
  const out = execFileSync(process.execPath, ["probe.mjs"], { cwd: root, encoding: "utf8", env });
  return JSON.parse(out.trim().split("\n").at(-1)!);
}

describe(
  "vite dev: a package of the app left to Node creates the instance",
  { timeout: 60_000 },
  () => {
    // These tests run under Vitest themselves: a plain `vite dev` (and the probe's Node) has no
    // VITEST.
    beforeEach(() => vi.stubEnv("VITEST", undefined));

    it("without the plugin: one copy, the production one", () => {
      const root = app();
      wrapped(root);
      expect(twoCopies(root, {}, false)).toBe("one copy");
    });

    it("with the plugin the development core reading it says two copies are loaded, and how to load one", () => {
      const root = app();
      wrapped(root);
      const said = twoCopies(root, {});
      expect(said).toContain("this instance was not created by this copy of @comvi/core");
      expect(said).toContain(
        "two copies of the core are loaded, as on a dev server that leaves the package importing @comvi/core to Node (list that package in ssr.noExternal; where @comvi/core itself is left to Node too, NODE_OPTIONS=--conditions=development also works)",
      );
    });

    it("Node's development condition alone does not help: Node and Vite each load a development core", () => {
      const root = app();
      wrapped(root);
      const said = twoCopies(root, {}, true, {
        ...process.env,
        NODE_OPTIONS: "--conditions=development",
      });
      expect(said).toContain("two copies of the core are loaded");
    });

    it("where @comvi/core itself is left to Node too, Node's development condition: one copy", () => {
      const root = app();
      wrapped(root);
      const config = { ssr: { external: ["@comvi/core"] } };
      expect(twoCopies(root, config)).toContain("two copies of the core are loaded");
      const env = { ...process.env, NODE_OPTIONS: "--conditions=development" };
      expect(twoCopies(root, config, true, env)).toMatch(/^one copy$/);
    });

    it("with the wrapper in ssr.noExternal, as the message says: one copy", () => {
      const root = app();
      wrapped(root);
      expect(twoCopies(root, { ssr: { noExternal: ["wrapper"] } })).toMatch(/^one copy$/);
    });

    it("with the wrapper also in an explicit ssr.external, which wins over noExternal: two copies until that entry goes", () => {
      const root = app();
      wrapped(root);
      const both = { ssr: { external: ["wrapper"], noExternal: ["wrapper"] } };
      expect(twoCopies(root, both)).toContain("two copies of the core are loaded");
      // The documented fix: remove the wrapper from `ssr.external` first, then list it in
      // `ssr.noExternal`.
      expect(twoCopies(root, { ssr: { external: [], noExternal: ["wrapper"] } })).toMatch(
        /^one copy$/,
      );
    });
  },
);

// What the server does: an edit is an event with the new messages for the page's script (typegen's
// `hotClient`, tested there; the browser end to end in scripts/examples-e2e), and the next server
// render has the edit.
// Vite's watcher is off and each edit is reported to it by hand, as chokidar would: a real
// watcher may also report the catalogs `app()` wrote just before the server started.
describe("vite dev: a catalog edit", { timeout: 60_000 }, () => {
  const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 25 });
  beforeEach(() => vi.stubEnv("VITEST", undefined));
  const RELOAD = { type: "full-reload", path: "*" };
  const EDITED = { ...(CATALOGS["en.json"] as object), title: "Edited" };
  /** The fingerprints of `CATALOGS["en.json"]` and of `EDITED`. */
  const SUM = "81:1319646479";
  const SUM_EDITED = "82:981271504";
  /** The event of a saved `en.json`, after the version `CATALOGS` has was served. */
  const PLACED = {
    type: "custom",
    event: "comvi:catalog",
    data: {
      pair: "en:default",
      messages: EDITED,
      sum: SUM_EDITED,
      own: [SUM, SUM_EDITED],
      served: [`en:default ${SUM_EDITED}`],
    },
  };

  /** An entry that imports `catalog` and another JSON, and accepts both in place. */
  function entry(root: string, catalog = "./src/locales/en.json"): void {
    fs.writeFileSync(path.join(root, "data.json"), JSON.stringify({ n: 1 }));
    fs.writeFileSync(
      path.join(root, "entry.js"),
      [
        `import en from "${catalog}";`,
        'import data from "./data.json";',
        `import.meta.hot?.accept(["${catalog}", "./data.json"], () => {});`,
        "export default [en, data];",
        "",
      ].join("\n"),
    );
  }

  type Payload = { type: string; event?: string; data?: any };

  const answerPings = (s: ViteDevServer) =>
    s.ws.on("test:ping", (_data, client) => client.send("test:pong"));

  /** A dev server with the entry in the browser's graph, and what a page of it is sent. */
  async function devWith(root: string, plugins: Plugin[] = [comviTypes(PLUGIN)], watch = false) {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const s = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins,
      server: { host: "127.0.0.1", port: 0, ...(watch ? {} : { watch: null }) },
    });
    servers.push(s);
    await s.listen();
    await until(() => expect(fs.existsSync(path.join(root, OUT))).toBe(true));
    await s.environments.client.transformRequest("/entry.js");
    answerPings(s);
    const { sent, settled } = await page(s);
    return { s, sent, settled };
  }

  /**
   * A page's connection as Vite's client opens it. `age`: the page's script says it is ready and
   * that the page began so many ms ago; `null`: it never does; `first`: it
   * says so without the age. `settled()` resolves once
   * everything the server sent so far is in `sent`.
   */
  async function page(s: ViteDevServer, age: number | null = 0, first = false) {
    const { port } = s.httpServer!.address() as { port: number };
    const socket = new WebSocket(
      `ws://127.0.0.1:${port}/?token=${s.config.webSocketToken}`,
      "vite-hmr",
    );
    sockets.push(socket);
    const sent: Payload[] = [];
    let pong = () => {};
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data as string) as Payload;
      if (message.event === "test:pong") pong();
      else if (message.event === "comvi:ready" && !first) say("comvi:ready", age);
      else if (message.type !== "connected" && message.type !== "ping") sent.push(message);
    };
    await new Promise((resolve) => (socket.onopen = resolve));
    const say = (event: string, data?: unknown) =>
      socket.send(JSON.stringify({ type: "custom", event, data }));
    const settled = () =>
      new Promise<void>((resolve) => {
        pong = resolve;
        say("test:ping");
      });
    if (age !== null) say("comvi:ready");
    // The second time round the answer has been handled too.
    await settled();
    await settled();
    return { sent, settled, socket };
  }
  const sockets: WebSocket[] = [];
  afterEach(() => sockets.splice(0).forEach((socket) => socket.close()));

  /** Writes `content` to `file` and reports the change; resolves once the page was told. */
  async function edit(s: ViteDevServer, file: string, content: unknown): Promise<void> {
    fs.writeFileSync(file, JSON.stringify(content));
    await hmr(s, "change", file);
  }

  async function hmr(
    s: ViteDevServer,
    event: "change" | "unlink" | "add",
    file: string,
  ): Promise<void> {
    const other = await page(s);
    s.watcher.emit(event, file);
    await until(() => expect(other.sent.length).toBeGreaterThan(0));
    other.socket.close();
  }

  /** The files whose update every plugin has seen, for a save that sends nothing. */
  function seen(): { files: string[]; plugin: Plugin } {
    const files: string[] = [];
    return {
      files,
      plugin: {
        name: "seen",
        hotUpdate: {
          order: "post",
          handler(update) {
            if (this.environment.name === "client") files.push(update.file);
          },
        },
      },
    };
  }

  /** An entry that imports `en.json` and leaves its update to whoever handles it. */
  const importer = (root: string) =>
    fs.writeFileSync(
      path.join(root, "entry.js"),
      'import en from "./src/locales/en.json";\nexport default [en];\n',
    );

  const types = (sent: Payload[]) => sent.map(({ type }) => type);
  const locales = (root: string, rel: string) => path.join(root, "src/locales", rel);

  it("a catalog a server render imported → the new messages for the page; the server renders the edit through its entry", async () => {
    const root = app();
    entry(root);
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
    await until(async () =>
      expect((await s.ssrLoadModule("/entry.js")).default[0].title).toBe("Edited"),
    );
  });

  it("a catalog deleted under import.meta.glob → one full reload", async () => {
    const root = app();
    fs.writeFileSync(
      path.join(root, "entry.js"),
      'export const catalogs = import.meta.glob("./src/locales/*.json");\n',
    );
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");
    await s.ssrLoadModule("/src/locales/en.json");
    fs.rmSync(locales(root, "de.json"));

    await hmr(s, "unlink", locales(root, "de.json"));
    await settled();

    expect(sent).toEqual([RELOAD]);
  });

  it.each(["unlink", "add"] as const)(
    "a catalog %s under import.meta.glob → the reloaded browser gets the updated list",
    async (event) => {
      const root = app();
      fs.writeFileSync(
        path.join(root, "entry.js"),
        'export const catalogs = import.meta.glob("./src/locales/*.json");\n',
      );
      const { s, sent, settled } = await devWith(root);
      await s.ssrLoadModule("/entry.js");
      await s.ssrLoadModule("/src/locales/en.json");
      expect((await s.environments.client.transformRequest("/entry.js"))!.code).toContain(
        "de.json",
      );
      if (event === "unlink") fs.rmSync(locales(root, "de.json"));
      else write(root, "fr.json", { title: "Bonjour" });

      await hmr(s, event, locales(root, event === "unlink" ? "de.json" : "fr.json"));
      await settled();

      expect(sent).toEqual([RELOAD]);
      const code = (await s.environments.client.transformRequest("/entry.js"))!.code;
      if (event === "unlink") expect(code).not.toContain("de.json");
      else expect(code).toContain("fr.json");
    },
  );

  it("two plugins over the same catalogs → one event", async () => {
    const root = app();
    entry(root);
    const { s, sent, settled } = await devWith(root, [comviTypes(PLUGIN), comviTypes(PLUGIN)]);
    await s.ssrLoadModule("/entry.js");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  it("catalogs reached through a symlink to another folder (a workspace package) → the new messages for the page", async () => {
    const root = app();
    const shared = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "comvi-shared-")));
    roots.push(shared);
    fs.renameSync(path.join(root, "src/locales"), path.join(shared, "locales"));
    fs.symlinkSync(path.join(shared, "locales"), path.join(root, "src/locales"));
    entry(root);
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");

    await edit(s, path.join(shared, "locales/en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  it("a save the watcher reports under the symlink's name → the new messages for the page", async () => {
    const root = app();
    const shared = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "comvi-shared-")));
    roots.push(shared);
    fs.renameSync(path.join(root, "src/locales"), path.join(shared, "locales"));
    fs.symlinkSync(path.join(shared, "locales"), path.join(root, "src/locales"));
    entry(root);
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  it("a JSON outside the catalogs → the in-place update, no reload", async () => {
    const root = app();
    entry(root);
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");

    await edit(s, path.join(root, "data.json"), { n: 2 });
    await settled();

    expect(types(sent)).toEqual(["update"]);
  });

  it("a JSON in the catalogs folder outside the fileTemplate layout → the in-place update, no reload", async () => {
    const root = app();
    write(root, "meta/nested/info.json", { n: 1 });
    entry(root, "./src/locales/meta/nested/info.json");
    const { s, sent, settled } = await devWith(root);
    await s.ssrLoadModule("/entry.js");
    await s.ssrLoadModule("/src/locales/en.json");

    await edit(s, locales(root, "meta/nested/info.json"), { n: 2 });
    await settled();

    expect(types(sent)).toEqual(["update"]);
  });

  it("a client-only app that accepts the catalog itself → Vite's own update, no reload", async () => {
    const root = app();
    entry(root);
    const { s, sent, settled } = await devWith(root);

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(types(sent)).toEqual(["update"]);
  });

  it("a client-only app that imports the catalog → the new messages for the page", async () => {
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root);
    await s.environments.client.transformRequest("/src/locales/en.json");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  it("a nested catalog of a fileTemplate layout → its flat keys under its locale and namespace", async () => {
    const root = app();
    write(root, "pt-BR.shop.json", { cart: { title: "Carrinho" } });
    const options = { ...PLUGIN, fileTemplate: "{languageTag}.{namespace}.json" };
    write(root, "en.shop.json", { cart: { title: "Cart" } });
    importer(root);
    const { s, sent, settled } = await devWith(root, [comviTypes(options)]);
    await s.environments.client.transformRequest("/src/locales/pt-BR.shop.json");

    await edit(s, locales(root, "pt-BR.shop.json"), { cart: { title: "Cesta" } });
    await settled();

    expect(sent[0]).toMatchObject({
      event: "comvi:catalog",
      data: { pair: "pt-br:shop", messages: { "cart.title": "Cesta" } },
    });
  });

  it("a catalog no one loaded → its change without the messages (`server.fs.deny` may cover it)", async () => {
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root);

    await edit(s, locales(root, "de.json"), { title: "Neu" });
    await settled();

    expect(sent).toEqual([
      {
        type: "custom",
        event: "comvi:catalog",
        data: {
          pair: "de:default",
          sum: expect.stringMatching(/^\d+:\d+$/),
          own: [],
          served: [`en:default ${SUM}`],
        },
      },
    ]);
  });

  it("a page whose script never said it is ready → a full reload, the others the messages", async () => {
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root);
    await s.environments.client.transformRequest("/src/locales/en.json");
    const silent = await page(s, null);

    await edit(s, locales(root, "en.json"), EDITED);
    await Promise.all([settled(), silent.settled()]);

    expect(silent.sent).toEqual([RELOAD]);
    expect(sent).toEqual([PLACED]);
  });

  it("a page that says it is ready → asked for its age, once it is connected", async () => {
    const root = app();
    importer(root);
    const { s } = await devWith(root);

    const { sent } = await page(s, undefined, true);

    expect(sent).toEqual([{ type: "custom", event: "comvi:ready" }]);
  });

  it("a page that began before the last save and connects after it → a full reload; one that began after it → nothing", async () => {
    const root = app();
    importer(root);
    const { s } = await devWith(root);
    await edit(s, locales(root, "en.json"), EDITED);

    const before = await page(s, 60_000);
    const after = await page(s, 0);

    expect(before.sent).toEqual([RELOAD]);
    expect(after.sent).toEqual([]);
  });

  it("a catalog that does not parse → nothing for the page, and the repaired one is sent", async () => {
    const root = app();
    importer(root);
    const after = seen();
    const { s, sent, settled } = await devWith(root, [comviTypes(PLUGIN), after.plugin]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await s.environments.client.transformRequest("/src/locales/en.json");
    write(root, "en.json", '{ "title": ');
    s.watcher.emit("change", locales(root, "en.json"));
    await until(() => expect(after.files).toHaveLength(1));
    await settled();
    expect(sent).toEqual([]);

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  // Vite's own watcher. It may leave out a write this soon after another, but does not have to: the
  // read after an event that has none of its own is tested in typegen's `hot.test.ts`.
  it.each([
    ["a whole file", JSON.stringify({ title: "First" })],
    ["half a file", '{ "title": '],
  ])("%s, reported, then the last content 20 ms later → the last content", async (_name, first) => {
    const root = app();
    importer(root);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { s, sent } = await devWith(root, [comviTypes(PLUGIN)], true);
    await s.environments.client.transformRequest("/src/locales/en.json");
    // The watcher may still report what `app()` wrote before it started.
    write(root, "en.json", { title: "Warm" });
    await until(() => expect(sent.at(-1)?.data.messages).toEqual({ title: "Warm" }));

    const reported = new Promise((resolve) => s.watcher.once("change", resolve));
    write(root, "en.json", first);
    await reported;
    await new Promise((resolve) => setTimeout(resolve, 20));
    write(root, "en.json", EDITED);

    await until(() => expect(sent.at(-1)?.data.messages).toEqual(EDITED));
    const served = await s.environments.client.transformRequest("/src/locales/en.json");
    expect(served!.code).toContain("Edited");
  });

  it("a server environment names Vite's client by another id, and asks first → the page still has the script", async () => {
    const root = app();
    entry(root);
    const nitro: Plugin = {
      name: "nitro-like",
      enforce: "pre",
      resolveId(id, _importer, { ssr }) {
        return ssr && id.endsWith("/vite/dist/client/client.mjs")
          ? { id: `file://${id}`, external: true }
          : null;
      },
    };
    vi.spyOn(console, "info").mockImplementation(() => {});
    const s = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [comviTypes(PLUGIN), nitro],
      server: { middlewareMode: true, ws: false, watch: null },
    });
    servers.push(s);
    // `devWith()` would let the browser's environment ask first.
    await s.ssrLoadModule("/entry.js");

    const client = await s.environments.client.transformRequest("/@vite/client");

    expect(client!.code).toContain("virtual:comvi-hot");
  });

  it("two files of one locale and namespace → a full reload", async () => {
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root);
    write(root, "default/en.json", { title: "Twin" });
    await s.environments.client.transformRequest("/src/locales/en.json");
    await s.environments.client.transformRequest("/src/locales/default/en.json");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([RELOAD]);
  });

  it("the server is restarted while a save is read → nothing for the new pages, whose saves arrive", async () => {
    const root = app();
    importer(root);
    let begin = () => {};
    const begun = new Promise<void>((resolve) => (begin = resolve));
    const first: Plugin = { name: "first", hotUpdate: { order: "pre", handler: () => begin() } };
    const { s } = await devWith(root, [comviTypes(PLUGIN), first]);
    await s.environments.client.transformRequest("/src/locales/en.json");
    write(root, "en.json", { title: "Before" });
    s.watcher.emit("change", locales(root, "en.json"));
    await begun;

    await s.restart();
    answerPings(s);
    const { sent, settled } = await page(s);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await settled();
    expect(sent).toEqual([]);

    await s.environments.client.transformRequest("/src/locales/en.json");
    await edit(s, locales(root, "en.json"), EDITED);
    await settled();
    expect(sent.at(-1)).toMatchObject({ event: "comvi:catalog", data: { messages: EDITED } });
  });

  it("two plugins over two folders → each knows the versions of the other's", async () => {
    const root = app();
    importer(root);
    write(root, "../admin/admin/en.json", { title: "Twin" });
    const admin = comviTypes({ from: "./src/admin", sourceLocale: "en", out: "admin.d.ts" });
    const { s, sent, settled } = await devWith(root, [comviTypes(PLUGIN), admin]);
    await s.environments.client.transformRequest("/src/locales/en.json");
    await s.environments.client.transformRequest("/src/admin/admin/en.json");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([
      {
        ...PLACED,
        data: { ...PLACED.data, served: [...PLACED.data.served, "en:admin 18:1197337021"] },
      },
    ]);
  });

  it("a plugin reused for a second server → nothing of the first one's", async () => {
    const plugin = comviTypes(PLUGIN);
    const old = app();
    importer(old);
    const first = await devWith(old, [plugin]);
    await first.s.environments.client.transformRequest("/src/locales/en.json");
    await first.s.close();
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root, [plugin]);
    await s.environments.client.transformRequest("/src/locales/en.json");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([PLACED]);
  });

  it("a catalog a web worker imports → a full reload", async () => {
    const root = app();
    importer(root);
    const { s, sent, settled } = await devWith(root);
    await s.environments.client.transformRequest("/entry.js?worker_file&type=module");
    await s.environments.client.transformRequest("/src/locales/en.json");

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(sent).toEqual([RELOAD]);
  });

  it("the client every dev page loads → imports the page's script", async () => {
    const root = app();
    importer(root);
    const { s } = await devWith(root);

    const client = await s.environments.client.transformRequest("/@vite/client");
    const entry = await s.environments.client.transformRequest("/entry.js");

    expect(client!.code).toContain("virtual:comvi-hot");
    expect(entry!.code).not.toContain("virtual:comvi-hot");
  });

  it("types from a schema file, no catalogs folder → the client as Vite has it", async () => {
    const root = app();
    importer(root);
    const source = new LocalSource({ dir: path.join(root, "src/locales"), sourceLocale: "en" });
    source.refresh();
    fs.writeFileSync(path.join(root, "schema.json"), serializeWireSchema(source.schema().schema));
    const { s } = await devWith(root, [comviTypes({ from: "./schema.json" })]);

    const client = await s.environments.client.transformRequest("/@vite/client");

    expect(client!.code).not.toContain("virtual:comvi-hot");
  });

  it("a plugin reused under Vitest after a server render → Vite's own update, no reload", async () => {
    const root = app();
    entry(root);
    const plugin = comviTypes(PLUGIN);
    const first = await devWith(root, [plugin]);
    await first.s.ssrLoadModule("/entry.js");
    await first.s.close();
    vi.stubEnv("VITEST", "true");
    const { s, sent, settled } = await devWith(root, [plugin]);

    await edit(s, locales(root, "en.json"), EDITED);
    await settled();

    expect(types(sent)).toEqual(["update"]);
  });

  it("Vite 5 (`handleHotUpdate`) → the messages for the page, and the importers of the catalog are run again on the server", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const root = app();
    const file = locales(root, "en.json");
    const importerModule = { url: "/entry.js", importers: new Set(), acceptedHmrDeps: new Set() };
    const mod = {
      url: "/en.json",
      importers: new Set([importerModule]),
      acceptedHmrDeps: new Set(),
    };
    const sent: Payload[] = [];
    const client = { send: (message: Payload) => sent.push(message) };
    const listeners: Record<string, (data: unknown, from: unknown) => void> = {};
    const invalidated: unknown[] = [];
    const server = {
      ws: {
        clients: new Set([client]),
        on: (event: string, listener: (typeof listeners)[string]) => (listeners[event] = listener),
      },
      moduleGraph: {
        onFileChange: (path: string) => invalidated.push(path),
        invalidateModule: (...[module, , , isHmr]: unknown[]) => invalidated.push([module, isHmr]),
      },
    };
    const plugin = comviTypes(PLUGIN) as any;
    plugin.configResolved({ root, command: "serve" });
    plugin.configureServer(server);
    listeners["comvi:ready"]!(0, client);
    const context = { resolve: async () => null };
    await plugin.transform.call(context, fs.readFileSync(file, "utf8"), file, { ssr: true });
    write(root, "en.json", EDITED);

    const result = await plugin.handleHotUpdate({ file, modules: [mod], server, timestamp: 1 });
    plugin.buildEnd();

    expect(result).toEqual([]);
    expect(sent).toEqual([PLACED]);
    expect(invalidated).toEqual([file, [mod, false], [importerModule, false]]);
  });
});
