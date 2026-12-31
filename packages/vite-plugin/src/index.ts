/**
 * @comvi/vite-plugin — the typed-translations declaration from local JSON catalogs, on
 * `vite dev` and `vite build`.
 *
 * A thin wrapper over the typegen Node API (the workspace-private typegen package, inlined at build time):
 * `vite build` (and a Vitest run) calls `generate()` once and fails on an error; `vite dev`
 * runs `watch()` until the server closes. The bytes are the ones `comvi typegen --from`, Next and
 * Nuxt write for the same catalogs.
 *
 * On `vite dev` it also has a server render load the development builds of the Comvi packages:
 * Vite leaves most packages to Node (external) without the `development` condition, so under
 * most frameworks the core's development reports and checks were off on the dev server.
 *
 * @example
 * ```ts
 * import { comviTypes } from "@comvi/vite-plugin";
 *
 * export default defineConfig({
 *   plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" })],
 * });
 * ```
 */
import fs from "node:fs";
import path from "node:path";
import * as vite from "vite";
import type { Plugin } from "vite";
import {
  catalogHot,
  generate,
  watch,
  LocalSource,
  type GenerateMessage,
  type Watcher,
} from "@comvi/typegen";

export interface ComviTypesOptions {
  /**
   * The catalogs: a directory of JSON files (`<locale>.json` is the `default` namespace,
   * `<namespace>/<locale>.json` the others), or a wire schema v2 file such as
   * `.comvi/schema.json` from `comvi pull`. Resolved against the Vite root.
   */
  from: string;
  /** The declaration file to write. @default './src/types/i18n.d.ts' */
  out?: string;
  /** The locale the types come from; required when the directory has more than one. */
  sourceLocale?: string;
  /** Maps a file to its locale and namespace. @default '{namespace}/{languageTag}.json' */
  fileTemplate?: string;
  /**
   * The module the declaration augments. By default the Comvi package the app's
   * `package.json` declares (`@comvi/core`, else its binding).
   */
  augment?: string;
}

const PREFIX = "[@comvi/vite-plugin]";

/**
 * Vite's own external conditions, what an unset `resolve.externalConditions` means. Read off the
 * namespace: Vite 5 and 6 do not export them (a named import fails the app's config load there),
 * and Vite 6's are `["node"]`.
 */
const viteDefaults = (): readonly string[] =>
  (vite as { defaultExternalConditions?: readonly string[] }).defaultExternalConditions ?? ["node"];

function print({ level, text }: GenerateMessage): void {
  (level === "info" ? console.info : level === "warn" ? console.warn : console.error)(
    `${PREFIX} ${text}`,
  );
}

/** The last file event each channel was sent a reload for: one per event, however many instances. */
const reloaded = new WeakMap<object, string>();
function once(channel: object, { file, timestamp }: { file: string; timestamp: number }): boolean {
  const event = `${timestamp}:${file}`;
  if (reloaded.get(channel) === event) return false;
  reloaded.set(channel, event);
  return true;
}

export function comviTypes(options: ComviTypesOptions): Plugin {
  if (typeof options?.from !== "string" || options.from === "")
    throw new TypeError(
      `${PREFIX} \`from\` must name the catalogs directory, e.g. "./src/locales"`,
    );

  let root = process.cwd();
  let build = false;
  let watcher: Watcher | undefined;
  /** The catalog layouts: `from` as configured and its real path (a symlinked workspace). */
  let layouts: LocalSource[] = [];
  /** A catalog this plugin reads, by the `fileTemplate` layout of the `from` directory. */
  const isCatalog = (file: string): boolean =>
    layouts.some((layout) => layout.namespaceOf(file) !== undefined);
  /** Whether a server render on this dev server has imported a catalog through Vite. */
  let rendered = false;
  let hot = catalogHot([]);
  const settings = () => ({
    from: options.from,
    out: options.out ?? "./src/types/i18n.d.ts",
    root,
    sourceLocale: options.sourceLocale,
    fileTemplate: options.fileTemplate,
    augment: options.augment,
    onMessage: print,
  });

  return {
    name: "comvi-types",
    enforce: "pre",

    // `vite dev` (not `vite preview`), every server environment, last (so it sees what the app
    // and every framework plugin set), whatever the plugin order. Two ways, as a framework may
    // undo either one:
    // - `noExternal`: Vite processes the Comvi packages with its own conditions, `development`
    //   among them, whichever runner then evaluates the render (one that imports the packages
    //   left external by their bare name, such as Nitro's, resolves them with Node's conditions);
    // - `externalConditions`: where a framework plugin still lists a Comvi package as external
    //   (`ssr.external` wins over `noExternal`), Vite resolves it with these, which by default
    //   have no `development`. Setting them replaces Vite's defaults, so an unset one starts
    //   from those. This is app-wide: any package left to Node that ships a `development`
    //   build loads that build on the dev server.
    // `vite build`, `vite preview`, a production mode or `NODE_ENV`, and Vitest are left as they are.
    configEnvironment: {
      order: "post",
      handler(name, config, env) {
        // A production mode or `NODE_ENV=production` (Vite's `isProduction`, whatever the mode),
        // and Vitest (which starts a server too), are not `vite dev`.
        if (env.command !== "serve" || env.isPreview || env.mode === "production") return;
        if (process.env.NODE_ENV === "production") return;
        if (process.env.VITEST) return;
        if (name === "client" || config.consumer === "client") return;
        const conditions = config.resolve?.externalConditions;
        const own = config.resolve?.conditions;
        // An app or a framework that asks for the production builds is left as it is.
        if (conditions?.includes("production") || own?.includes("production")) return;
        return {
          resolve: {
            noExternal: [/^@comvi\//],
            // The conditions Vite resolves the Comvi packages it processes with: its own server
            // ones have `development` in dev (`development|production`); a list the app or a
            // framework set may not, and is kept.
            ...(own && !own.some((c) => c === "development" || c === "development|production")
              ? { conditions: ["development"] }
              : {}),
            ...(conditions?.includes("development")
              ? {}
              : {
                  externalConditions: conditions
                    ? ["development"]
                    : ["development", ...viteDefaults()],
                }),
          },
        };
      },
    },

    configResolved(config) {
      root = config.root;
      const from = path.resolve(root, options.from);
      layouts = [];
      // A schema file is not imported by the app: only a catalogs directory has a layout.
      if (fs.statSync(from, { throwIfNoEntry: false })?.isDirectory())
        for (const dir of new Set([from, fs.realpathSync(from)]))
          layouts.push(new LocalSource({ dir, fileTemplate: options.fileTemplate }));
      // Vitest merges vite.config and starts a server (VITEST is set before it reads the
      // config): there the declaration is generated once, as in a build, and not watched.
      build = config.command === "build" || !!process.env.VITEST;
      // Each server has its own. A catalog that does not parse is reported by the watcher.
      hot = catalogHot(build ? [] : layouts);
    },

    async buildStart() {
      if (!build) return;
      try {
        await generate(settings());
      } catch (error) {
        // A build must not ship against types that no longer match the catalogs.
        throw Object.assign(
          new Error(
            `${PREFIX} Cannot generate ${path.relative(root, path.resolve(root, settings().out))}: ${(error as Error).message}`,
          ),
          { cause: error },
        );
      }
    },

    configureServer(server) {
      rendered = false;
      hot.open(server);
      // Only Vitest starts a server with `build` set. Said once, so a server started inside a
      // Vitest process (which inherits VITEST) does not go without a watcher unnoticed.
      if (build) {
        print({
          level: "info",
          text: `under Vitest: ${path.relative(root, path.resolve(root, settings().out))} is written once, not watched`,
        });
        return;
      }
      // One watcher per server; a reloaded config closes the old server (and with it this
      // watcher) first, and typegen keeps one writer per file even if it does not.
      watcher?.close();
      watcher = watch(settings());
    },

    // A catalog edit on `vite dev` is put in place in the open page (typegen's `hot.ts`): the
    // page's script updates the instances, or reloads the page when it cannot tell that they
    // hold this very file. A new or deleted catalog reloads a page once a server render has
    // imported a catalog through Vite; until then Vite's own update runs.
    resolveId: (id) => hot.hooks.resolveId(id),
    load: (id) => hot.hooks.load(id),
    transform(code, id, opts) {
      if (!build && !rendered && opts?.ssr && isCatalog(id.split("?")[0]!)) rendered = true;
      return hot.hooks.transform.call(this, code, id, opts);
    },

    // Vite 6 and later, one update per environment, after the other plugins' (`import.meta.glob`
    // adds its importers on a new or deleted catalog). Every server environment re-runs its render
    // from the entry: an importer that accepts the catalog's update would otherwise keep the old
    // messages, so the next render would too.
    hotUpdate: {
      order: "post",
      async handler(update) {
        if (build || !isCatalog(update.file)) return;
        const env = this.environment;
        const client = env.config.consumer === "client";
        if (client && env !== update.server.environments.client) return; // its websocket is the browser's
        if (client && update.type === "update") {
          // The importers stay as they are: a module imported again under a new URL would create
          // a second instance.
          return (await hot.save(update.server, update, rendered)) ? [] : undefined;
        }
        if (!rendered) return;
        // The browser too: a new or deleted catalog's glob importer would serve its old list.
        const seen = new Set<vite.EnvironmentModuleNode>();
        const invalidate = (mod: vite.EnvironmentModuleNode): void => {
          if (seen.has(mod)) return;
          seen.add(mod);
          env.moduleGraph.invalidateModule(mod, new Set(), update.timestamp, true);
          mod.importers.forEach(invalidate);
        };
        update.modules.forEach(invalidate);
        if (once(env.hot, update))
          env.hot.send(
            client
              ? { type: "full-reload", path: "*" }
              : { type: "full-reload", triggeredBy: update.file, path: "*" },
          );
        return [];
      },
    },

    // Vite 5: one module graph for the browser and the server render, and one update (on a
    // save; a new or deleted catalog takes Vite's own path). It is replaced with the message to
    // the page, so the catalog and every module that imports it, directly or not, are invalidated
    // here, without a new URL in the browser (see above).
    async handleHotUpdate(update) {
      const { file, modules, server, timestamp } = update;
      if ((server as { environments?: unknown }).environments) return; // Vite 6+: `hotUpdate`
      if (build || !isCatalog(file)) return;
      if (!(await hot.save(server, update, rendered))) return;
      const seen = new Set<(typeof modules)[number]>();
      const invalidate = (mod: (typeof modules)[number]): void => {
        if (seen.has(mod)) return;
        seen.add(mod);
        server.moduleGraph.invalidateModule(mod, new Set(), timestamp, false);
        mod.importers.forEach(invalidate);
      };
      modules.forEach(invalidate);
      return [];
    },

    buildEnd() {
      // `vite dev`: called when the server closes.
      watcher?.close();
      watcher = undefined;
    },
  };
}
