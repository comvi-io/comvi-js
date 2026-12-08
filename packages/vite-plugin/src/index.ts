/**
 * @comvi/vite-plugin — the typed-translations declaration from local JSON catalogs, on
 * `vite dev` and `vite build`.
 *
 * A thin wrapper over the typegen Node API (the workspace-private typegen package, inlined at build time):
 * `vite build` calls `generate()` once and fails the build on an error; `vite dev` runs
 * `watch()` until the server closes. The bytes are the ones `comvi typegen --from`, Next and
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
import path from "node:path";
import * as vite from "vite";
import type { Plugin } from "vite";
import { generate, watch, type GenerateMessage, type Watcher } from "@comvi/typegen";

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

/** True when this list of externals names a Comvi package, or is `true` (everything). */
const namesComvi = (external: unknown): boolean =>
  external === true ||
  (Array.isArray(external) &&
    external.some((id) => typeof id === "string" && id.startsWith("@comvi/")));

function print({ level, text }: GenerateMessage): void {
  (level === "info" ? console.info : level === "warn" ? console.warn : console.error)(
    `${PREFIX} ${text}`,
  );
}

export function comviTypes(options: ComviTypesOptions): Plugin {
  if (typeof options?.from !== "string" || options.from === "")
    throw new TypeError(
      `${PREFIX} \`from\` must name the catalogs directory, e.g. "./src/locales"`,
    );

  let root = process.cwd();
  let build = false;
  let watcher: Watcher | undefined;
  /** The server environments whose config lists a Comvi package as external. */
  const chosen = new Set<string>();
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

    // The app's own choice, read before the framework plugins add theirs (comviTypes() is listed
    // first): a Comvi package it lists as external stays as the app set it, conditions included.
    config: {
      order: "pre",
      handler(config) {
        chosen.clear();
        if (namesComvi(config.ssr?.external)) chosen.add("ssr");
        for (const [name, env] of Object.entries(config.environments ?? {}))
          if (namesComvi(env?.resolve?.external)) chosen.add(name);
        if (namesComvi(config.resolve?.external)) chosen.add("*");
      },
    },

    // `vite dev` (not `vite preview`), every server environment the app did not decide for
    // itself, last (so it sees what the app and every framework plugin set). Two ways, as a
    // framework may undo either one:
    // - `noExternal`: Vite processes the Comvi packages with its own conditions, `development`
    //   among them, whichever runner then evaluates the render (one that imports the packages
    //   left external by their bare name, such as Nitro's, resolves them with Node's conditions);
    // - `externalConditions`: where a framework plugin still lists a Comvi package as external
    //   (`ssr.external` wins over `noExternal`), Vite resolves it with these, which by default
    //   have no `development`. Setting them replaces Vite's defaults, so an unset one starts
    //   from those. This is app-wide: any package left to Node that ships a `development`
    //   build loads that build on the dev server.
    // `vite build` is left as it is.
    configEnvironment: {
      order: "post",
      handler(name, config, env) {
        if (env.command !== "serve" || env.isPreview) return;
        if (name === "client" || config.consumer === "client") return;
        if (chosen.has(name) || chosen.has("*")) return;
        const conditions = config.resolve?.externalConditions;
        return {
          resolve: {
            noExternal: [/^@comvi\//],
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
      build = config.command === "build";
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

    configureServer() {
      // One watcher per server; a reloaded config closes the old server (and with it this
      // watcher) first, and typegen keeps one writer per file even if it does not.
      watcher?.close();
      watcher = watch(settings());
    },

    buildEnd() {
      // `vite dev`: called when the server closes.
      watcher?.close();
      watcher = undefined;
    },
  };
}
