import {
  defineNuxtModule,
  createResolver,
  findPath,
  addPlugin,
  addTemplate,
  addImports,
  addComponent,
  addServerImports,
  addServerPlugin,
  addRouteMiddleware,
  extendPages,
  updateTemplates,
} from "@nuxt/kit";
import { mkdirSync, readFileSync, readdirSync, statSync, watch, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, resolve as resolvePath } from "node:path";
import { LocalSource, parseWireSchema } from "@comvi/typegen";
import type { NuxtModule, NuxtPage } from "@nuxt/schema";
import type {
  NuxtI18nOptions,
  ResolveAcceptLanguage,
  ResolvedLocaleDetection,
  LocaleObject,
} from "./types";
import { detectionTemplate } from "./locale-options";
import { setupHot } from "./hot";
import { shellScript, staticSite, type StaticNitro } from "./static-site";
import { setupTypes } from "./typegen";
import { catalogDir, catalogsSource, isWithin, scanCatalogs } from "./catalogs";
import {
  checkRoutingOptions,
  findUnknownRoutingOptionKeys,
  normalizeRoutingOptions,
  NUXT_ROUTING_KEYS,
  checkLinkOrigin,
  checkLocalePrefixes,
  hasPrefixes,
  validateDomains,
  prefixOf,
  prefixUse,
  routingError,
  type PathnamesMap,
  type PluginRouting,
} from "./runtime/_vendor/locale-routing";
import {
  checkExperimental,
  checkLayerOptions,
  checkPageMeta,
  checkRequired,
  checkRouterSlash,
  checkGenerate,
  checkPrefixHeads,
  checkPrerendered,
  checkTrust,
  checkStatic,
  checkLocalePages,
  unprefixedOf,
  checkPathnames,
  prefixHeads,
  transitHeads,
  transitPath,
  generateRoutes,
  isRedirectStub,
  type GenerateState,
  type NuxtLayer,
  type RouteTables,
} from "./routes";

// `nuxt-module-build` emits the published root declaration from this file, so
// the public type vocabulary lives here: what this block exports is what
// consumers resolving `@comvi/nuxt` receive.
export type {
  NuxtI18nOptions,
  NuxtI18nTypes,
  NuxtI18nCatalogs,
  NuxtI18nFileOptions,
  I18nOptionsFactory,
  I18nOptionsContext,
  LocaleObject,
  LocalePrefixMode,
  LocaleCookieConfig,
  LocaleCookieOptions,
  LocaleDetectionConfig,
  LocaleDetectionSource,
  ResolveAcceptLanguage,
} from "./types";
// Translated parameter values per locale, the argument of `useLocaleParams`; the name
// `@comvi/next` gives the same type (its `LocaleParams` is the component). `comvi.domains`
// entries and the `comvi.pathnames` map.
export type {
  LocaleParams as LocaleParamsValue,
  PathnamesMap,
} from "./runtime/_vendor/locale-routing";
export type { DomainConfig } from "./types";
// The options of `useTranslation(event, options)`.
export type { UseTranslationOptions } from "./runtime/server/utils/useTranslation";
// A generated comvi.d.ts that augments `@comvi/nuxt` (the package the app declared) reaches
// the core's `Catalogs` through this named re-export, and imports `Tag` from it (typegen v2).
// `NsArg` types a wrapper hook's namespace: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`.
export type { I18n, Catalogs, NsArg, Tag } from "@comvi/core";
// A key or its params: the core's own. A wrapper's `t` is `UseI18n<"shop">["t"]`, what the
// auto-imported `useI18n("shop")` returns (`@comvi/vue`'s own).
export type { KeysOf, ParamsFor } from "@comvi/core";
export type { UseI18n } from "@comvi/vue";

function normalizeLocales(locales: (string | LocaleObject)[]): {
  codes: string[];
  objects: Record<string, LocaleObject>;
} {
  const codes: string[] = [];
  const objects: Record<string, LocaleObject> = {};
  for (const [i, locale] of locales.entries()) {
    const object = typeof locale === "string" ? { code: locale } : locale;
    if ("iso" in object) {
      throw new Error(
        `[@comvi/nuxt] \`comvi.locales[${i}].iso\` is not an option: use \`comvi.locales[${i}].language\`.`,
      );
    }
    // A repeated code is one locale, the first one wins (two layers' `locales` arrays are
    // refused before this: `layer_merge`).
    if (objects[object.code]) continue;
    codes.push(object.code);
    objects[object.code] = object;
  }
  return { codes, objects };
}

interface RouterOptionsContext {
  files: { path: string; optional?: boolean }[];
}

/**
 * The module's router options file. Spread last by Nuxt, so its `routes` wins: it runs the
 * `routes` of the last earlier file that has one first, as Nuxt would have
 * (`await routes(r) ?? r`). Then:
 * - with a map (`mark`), it marks the map's records `sensitive` (their `meta.comvi.key`);
 * - it adds one record for each transit prefix (`transit`, the record paths; `routes.ts`), after
 *   every page's, with the page `page`. The records are the router's only: no page of the app,
 *   so no hook, check or module that reads the pages sees them.
 */
function routerOptionsSource(
  files: readonly string[],
  mark: boolean,
  transit: readonly string[],
  page: string,
): string {
  return (
    files.map((f, i) => `import o${i} from ${JSON.stringify(f)};\n`).join("") +
    (transit.length ? `import page from ${JSON.stringify(page)};\n` : "") +
    `const prev = [${files.map((_, i) => `o${i}`).join(", ")}].reverse().find((o) => o && o.routes);\n` +
    (mark
      ? `const mark = (rs) => { for (const r of rs) { if (r.meta && r.meta.comvi && r.meta.comvi.key) r.sensitive = true; if (r.children) mark(r.children); } return rs; };\n`
      : `const mark = (rs) => rs;\n`) +
    // `<` as `\u003c` is the same string; CodeQL reads the replace as the sanitizer it requires.
    (transit.length
      ? `const all = (rs) => mark(rs).concat(${JSON.stringify(transit).replace(/</g, "\\u003c")}.map((path) => ({ path, component: page })));\n`
      : `const all = mark;\n`) +
    `export default { routes: (routes) => { const out = prev ? prev.routes(routes) : routes; return out && typeof out.then === "function" ? out.then((x) => all(x || routes)) : all(out || routes); } };\n`
  );
}

/**
 * Nitro serializes runtime config and normalizes every `undefined` value to
 * `""`, so unset options must be absent, not `undefined`.
 */
function withoutUndefined<T extends Record<string, unknown>>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as T;
}

/** 0.7 options with no 0.8 counterpart, and what to write instead. */
const REMOVED: Record<string, string> = {
  ns: "`namespaces`",
  defaultNs: "nothing: the default namespace is `default`",
  icu: "nothing: ICU is the core's compiler",
  basicHtmlTags: "tag handlers, `components` or slots of `<T>`",
  defaultParams: "params of `t()`",
  apiKey: "a private server route that reads its key from private `runtimeConfig`",
  setup: "the `plugins` and `onError` options of `comvi.i18n.ts`",
  detectBrowserLanguage: "`localeCookie` and `localeDetection`",
  fallbackLanguage: "`fallbackLocale`",
};

/** `comvi` keys besides the routing ones (unknown keys are errors). */
const MODULE_KEYS: readonly string[] = [
  ...NUXT_ROUTING_KEYS,
  "head",
  "timeZone",
  "fallbackLocale",
  "namespaces",
  "formats",
  "messages",
  "i18nModule",
  "types",
  "catalogs",
];

/**
 * `comvi.alternateLinks`: `false` or unset (off), `{ origin }` without `comvi.domains`,
 * `true` with them; the core's own check (`link_origin`), its place named as the app wrote it.
 */
function checkLinks(value: unknown, routing: PluginRouting): void {
  if (value === undefined) return;
  if (value !== true && (typeof value !== "object" || value === null || Array.isArray(value)))
    throw routingError(
      "@comvi/nuxt",
      "invalid_value",
      "`comvi.alternateLinks`",
      " true (with `domains`), `{ origin }`, false",
    );
  const options = value === true ? {} : (value as { origin?: string });
  for (const key of Object.keys(options))
    if (key !== "origin")
      throw routingError("@comvi/nuxt", "unknown_key", "`comvi.alternateLinks." + key + "`");
  checkLinkOrigin(
    options.origin,
    routing,
    "@comvi/nuxt",
    value === true ? "`comvi.alternateLinks` (true)" : "`comvi.alternateLinks.origin`",
  );
}

const comviNuxtModule: NuxtModule<NuxtI18nOptions> = defineNuxtModule<NuxtI18nOptions>({
  meta: {
    name: "@comvi/nuxt",
    configKey: "comvi",
    compatibility: {
      nuxt: "^3.12.3 || ^4.0.0",
    },
  },

  // No `locales` and no `defaultLocale` here: both are required, checked after Nuxt has
  // merged the layers.
  defaults: {
    localePrefix: "as-needed",
    head: true,
  },

  async setup(options, nuxt) {
    const input = options as unknown as Record<string, unknown>;
    for (const key of Object.keys(REMOVED)) {
      if (input[key] !== undefined) {
        throw new Error(`[@comvi/nuxt] \`comvi.${key}\` is not an option: use ${REMOVED[key]}.`);
      }
    }
    // Layers: Nuxt has merged their `comvi` options into `options`; a list or a map from
    // two layers is refused by the layers' names before anything reads it.
    const layers = (nuxt.options as unknown as { _layers?: readonly NuxtLayer[] })._layers ?? [];
    checkLayerOptions(layers);
    checkRequired(options);
    checkRoutingOptions(input, MODULE_KEYS, "@comvi/nuxt", "comvi.");
    // `nuxi generate` sets `_generate` and `nitro.static` (nuxi 3.37 and @nuxt/cli 4.1,
    // the CLIs of Nuxt 3.7–4.6). Generated pages are `route/index.html`; a link without the slash
    // takes one redirect on a plain static host (probed with Python's http.server).
    const generating = nuxt.options as unknown as {
      _generate?: boolean;
      nitro?: { static?: boolean };
    };
    checkGenerate(generating, options.domains);
    if ((generating._generate || generating.nitro?.static) && options.trailingSlash !== true)
      console.warn(
        "[@comvi/nuxt] `nuxt generate` writes every page as `route/index.html`: with `comvi.trailingSlash` false or unset, each generated link takes one redirect on a plain static host. Set `comvi.trailingSlash: true` to link to `route/` directly.",
      );
    checkRouterSlash(
      options.trailingSlash,
      (nuxt.options as unknown as { router?: { options?: { strict?: boolean } } }).router,
    );
    if (typeof options.timeZone !== "string" || !options.timeZone) {
      throw new Error(
        '[@comvi/nuxt] `comvi.timeZone` is required: the server and the browser must format dates in one zone. Add it to nuxt.config, e.g. `comvi: { timeZone: "UTC" }`.',
      );
    }
    try {
      new Intl.DateTimeFormat("en", { timeZone: options.timeZone });
    } catch {
      throw new Error(`[@comvi/nuxt] \`comvi.timeZone\` "${options.timeZone}" is not a time zone.`);
    }

    const { resolve } = createResolver(import.meta.url);
    const { codes: localeCodes, objects: localeObjects } = normalizeLocales(options.locales);
    // A start locale that is not a tag makes `createI18n` throw on every request: say so
    // at build time, by name.
    for (const code of [...localeCodes, options.defaultLocale]) {
      try {
        Intl.getCanonicalLocales(code);
      } catch {
        throw new Error(`[@comvi/nuxt] locale "${code}" is not a BCP 47 language tag.`);
      }
    }
    if (options.types !== undefined) setupTypes(nuxt, options.types, options.defaultLocale);
    // A name in `namespaces` the catalogs do not have is a typo that would load nothing: stop
    // the build. `types.from` is the one catalog the module has at build time, read
    // here at setup, before anything reads the option; inline `messages` provide `default`.
    // A source read successfully is the inventory, even an empty one. No `types`, or a source
    // that cannot be read (typegen's error, in `prepare:types`): no check.
    const from = options.types?.from;
    if (from && options.namespaces?.length) {
      const file = resolvePath(nuxt.options.rootDir, from);
      let have: string[] | undefined;
      let schema = false;
      try {
        if (statSync(file).isFile()) {
          schema = true;
          have = Object.keys(parseWireSchema(JSON.parse(readFileSync(file, "utf8"))).namespaces);
        } else {
          readdirSync(file);
          const source = new LocalSource({ dir: file, fileTemplate: options.types!.fileTemplate });
          have = [...source.stamps().keys()].map((rel) => source.namespaceOf(rel)!.ns);
        }
      } catch {
        // Unreadable: no inventory to check against.
      }
      if (have) {
        if (Object.keys(options.messages ?? {}).length) have.push("default");
        have = [...new Set(have)].sort();
        const unknown = options.namespaces.filter((ns) => !have!.includes(ns));
        if (unknown.length)
          throw new Error(
            `[@comvi/nuxt] \`comvi.namespaces\` names ${unknown.map((ns) => JSON.stringify(ns)).join(", ")}, which ` +
              (schema
                ? `the schema ${from} (\`comvi.types.from\`) does not have; it has: ${have.join(", ") || "none"}. Fix the name in \`comvi.namespaces\`, or update the schema (\`comvi pull\`) if the namespace is new.`
                : `the catalogs in ${from} (\`comvi.types.from\`) do not have; they have: ${have.join(", ") || "none"}. Fix the name in \`comvi.namespaces\`, or add the namespace's catalogs to ${from}.`),
          );
      }
    }

    // `comvi.catalogs`: the directory is checked here and read again each time the options
    // module is generated, so a file added in `nuxt dev` is in the next one.
    const catalogs =
      options.catalogs === undefined
        ? undefined
        : catalogDir(
            options.catalogs,
            nuxt.options.rootDir,
            (nuxt.options as unknown as { _prepare?: boolean })._prepare,
          );
    const scan = () => scanCatalogs(catalogs!, [...localeCodes, options.defaultLocale]);
    if (catalogs) {
      const found = scan();
      // A namespace the directory does not have would load nothing: the same typo check as
      // `comvi.types.from`'s. Inline `messages` provide `default`. An empty directory is a
      // warning, not a check.
      const have = new Set(found.map((entry) => entry.ns));
      if (Object.keys(options.messages ?? {}).length) have.add("default");
      const unknown = options.namespaces?.filter((ns) => !have.has(ns)) ?? [];
      if (!found.length && !catalogs.missing)
        console.warn(`[@comvi/nuxt] comvi.catalogs: no catalogs in ${catalogs.dir}`);
      else if (found.length && unknown.length)
        throw new Error(
          `[@comvi/nuxt] comvi.namespaces: ${unknown.join(", ")} not in ${catalogs.dir}, which has ${[...have].join(", ")}`,
        );
      // `nuxt dev`: an edit is put in place in the open page (`hot.ts`); a catalog added or
      // removed is a new map.
      if (nuxt.options.dev) {
        setupHot(catalogs, options, nuxt.options.rootDir);
        // Nitro's `#comvi/options` is generated again when Nitro rebuilds, which a new file
        // does not start: the module asks for it, as Nuxt does for its own templates.
        type Reload = { hooks: { callHook(name: "rollup:reload"): Promise<unknown> } };
        let nitro: Reload | undefined;
        (nuxt as unknown as { hook(name: "nitro:init", fn: (n: Reload) => void): void }).hook(
          "nitro:init",
          (n) => (nitro = n),
        );
        // One update per burst of events (`comvi pull` writes many files), only when the map
        // changed; a failed update is logged and tried again on the next event.
        let last = JSON.stringify(found);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const update = async () => {
          const next = JSON.stringify(scan());
          if (next === last) return;
          await updateTemplates({ filter: (t) => t.filename === "comvi.options.mjs" });
          await nitro?.hooks.callHook("rollup:reload");
          last = next;
        };
        const schedule = () => {
          clearTimeout(timer);
          timer = setTimeout(() => update().catch(console.error), 100);
        };
        // Nuxt's watcher covers the app's source directory; a directory elsewhere is the
        // module's to watch (Nuxt 3 ignores `watch` paths outside its source directories).
        nuxt.hook("builder:watch", (event, path) => {
          if (
            /^(add|unlink)/.test(event) &&
            isWithin(catalogs.dir, resolvePath(nuxt.options.srcDir, path))
          )
            schedule();
        });
        const own = isWithin(nuxt.options.srcDir, catalogs.dir)
          ? undefined
          : watch(catalogs.dir, { recursive: true }, schedule).on("error", console.error);
        nuxt.hook("close", () => {
          clearTimeout(timer);
          own?.close();
        });
      }
    }

    // A user module is addressed relative to srcDir first, then rootDir.
    const findUserModule = async (specifier: string): Promise<string | undefined> => {
      for (const cwd of [nuxt.options.srcDir, nuxt.options.rootDir]) {
        try {
          const found = await findPath(specifier, { cwd, type: "file" });
          if (found) return found;
        } catch {
          // try the next root
        }
      }
      return undefined;
    };
    // The directories `comvi.i18n` is looked up in, layer by layer in Nuxt's order (the app
    // first: its srcDir, then its rootDir; a layer's the same). The first layer that has the
    // file wins; factories are not merged.
    const lookup = [
      [nuxt.options.srcDir, nuxt.options.rootDir],
      ...layers.slice(1).map((layer) => {
        const root = layer.config?.rootDir ?? layer.cwd;
        return [
          layer.config?.srcDir && root ? resolvePath(root, layer.config.srcDir) : undefined,
          root,
        ];
      }),
    ].map((dirs) => [...new Set(dirs.filter((d): d is string => !!d))]);
    let optionsFile: string | undefined;
    if (options.i18nModule) optionsFile = await findUserModule(options.i18nModule);
    else
      for (const dirs of lookup) {
        for (const cwd of dirs) {
          optionsFile =
            (await findPath("./comvi.i18n", { cwd, type: "file" }).catch(() => undefined)) ??
            undefined;
          if (optionsFile) break;
        }
        if (optionsFile) break;
      }
    if (options.i18nModule && !optionsFile) {
      throw new Error(`[@comvi/nuxt] Failed to resolve comvi i18nModule: "${options.i18nModule}".`);
    }
    if (!options.i18nModule && !optionsFile) {
      // A file that does not RESOLVE (an extension Nuxt does not try) is the reachable
      // miss: the app would run with no loader, quietly.
      for (const cwd of lookup.flat()) {
        const entries = await readdir(cwd, { withFileTypes: true }).catch(() => []);
        const hit = entries.find((e) => e.isFile() && /^comvi\.i18n\.[^.]+$/u.test(e.name));
        if (hit) {
          console.warn(
            `[@comvi/nuxt] Found "${join(cwd, hit.name)}" but could not resolve "./comvi.i18n", so the app runs without its options. Give the file an extension Nuxt resolves (.ts, .mts, .js, .mjs) or point \`comvi.i18nModule\` at it.`,
          );
          break;
        }
      }
    }

    // Every option is fixed at build time: the route table and the generated modules are built
    // from them, so runtime config (and its `NUXT_PUBLIC_*` environment overrides) is not read.
    if (nuxt.options.runtimeConfig.public.comvi !== undefined)
      throw new Error(
        "[@comvi/nuxt] `runtimeConfig.public.comvi` is not read: the module's options are fixed at build time. Set them under `comvi` in nuxt.config.",
      );
    const localeCookieInput = options.localeCookie;
    const localeDetectionInput = options.localeDetection;
    for (const { key, use } of findUnknownRoutingOptionKeys({
      localeCookie: options.localeCookie,
      localeDetection: options.localeDetection,
    })) {
      throw new Error(
        `[@comvi/nuxt] \`comvi.${key}\` is not an option` + (use ? `: use \`comvi.${use}\`.` : "."),
      );
    }

    // The ONE schema `@comvi/next` normalizes through too, defaults included.
    const routing = normalizeRoutingOptions({
      locales: localeCodes,
      defaultLocale: options.defaultLocale,
      localePrefix: options.localePrefix,
      localeCookie: localeCookieInput,
      localeDetection: localeDetectionInput,
    });
    // `pathnames`: the EFFECTIVE options, the same list
    // of locales sharing the unprefixed route table the runtime passes to `resolvePath`.
    const pathnames = input.pathnames as PathnamesMap | undefined;
    // one segment after `/`, unique, no other locale's code; under `never` accepted and
    // inert (no URL carries a prefix, so none is read either).
    checkLocalePrefixes(options.localePrefixes, localeCodes, "@comvi/nuxt", "comvi.");
    const localePrefixes = hasPrefixes(routing.localePrefix) ? options.localePrefixes : undefined;
    // The first segments that name a locale; none may be a path the middleware leaves alone
    const heads = prefixHeads({ locales: localeCodes, localePrefixes });
    checkPrefixHeads([], heads);
    // the domains (the module key selects their code into the build, below).
    validateDomains(options.domains, localeCodes, "@comvi/nuxt", "comvi.");
    const domains = options.domains?.length ? options.domains : undefined;
    // an option that does nothing is an error, not a silent no-op
    checkTrust(options.trustForwardedHost, domains);
    // The locales that share the one unprefixed route table, the core's own list: every
    // locale under `never`; with domains, the top default and each domain's default where they
    // have an unprefixed URL; none otherwise (the default locale under `as-needed` has its own
    // records).
    const unprefixed = unprefixedOf({
      locales: localeCodes,
      defaultLocale: options.defaultLocale,
      localePrefix: routing.localePrefix,
      domains,
    });
    checkPathnames(pathnames, localeCodes, "@comvi/nuxt", {
      emptyRest: true,
      unprefixed,
      prefixes: localePrefixes,
      domains,
      defaultLocale: options.defaultLocale,
    });
    // Chosen at build time: `#build/comvi.hosts` imports the code of
    // `domains` and `alternateLinks` only when the module keys are set; Nitro's `#comvi/hosts`
    // (`useTranslation`'s host scope) only `domains`.
    const vendor = JSON.stringify(resolve("./runtime/_vendor/locale-routing"));
    const hostsData = JSON.stringify(
      withoutUndefined({ domains, trustForwardedHost: options.trustForwardedHost }),
    );
    // the `Link` header (`{ origin }` without domains, `true` with them), server-only: the
    // browser's build gets the plugin list without it (`import.meta.server` is folded there).
    // The origin as a URL writes it (lower case, no trailing slash), then the core's check
    const given = options.alternateLinks as unknown;
    const normalized =
      given &&
      typeof given === "object" &&
      typeof (given as { origin?: unknown }).origin === "string"
        ? {
            ...(given as object),
            origin: (given as { origin: string }).origin.toLowerCase().replace(/\/$/, ""),
          }
        : given;
    if (normalized !== false) checkLinks(normalized, { ...routing, locales: localeCodes, domains });
    const links =
      normalized === true || (typeof normalized === "object" && normalized)
        ? (normalized as true | { origin: string })
        : undefined;
    const hostsContents = () => {
      const none = JSON.stringify(resolve("./runtime/routing/no-hosts"));
      if (!domains && !links) return `export * from ${none};\n`;
      const use = JSON.stringify(resolve("./runtime/routing/use-hosts"));
      const link = links
        ? `alternateLinks(${JSON.stringify(links === true ? {} : { origin: links.origin })})`
        : "";
      // `import.meta.server` is folded in each build: the browser's has no `alternateLinks` (and,
      // without domains, nothing of the hosts code at all).
      return domains
        ? `import { domains${links ? ", alternateLinks" : ""} } from ${vendor};\n` +
            `import { appHosts } from ${use};\n` +
            `export const useHosts = appHosts([domains${links ? `, ...(import.meta.server ? [${link}] : [])` : ""}], ${hostsData});\n`
        : `import { alternateLinks } from ${vendor};\n` +
            `import { appHosts } from ${use};\n` +
            `import { useHosts as none } from ${none};\n` +
            `export const useHosts = import.meta.server ? appHosts([${link}], ${hostsData}) : none;\n`;
    };
    addTemplate({ filename: "comvi.hosts.mjs", getContents: hostsContents });
    const nitroHostsContents = () =>
      domains
        ? `import { domains } from ${vendor};\n` +
          `import { hostsFor } from ${JSON.stringify(resolve("./runtime/routing/hosts"))};\n` +
          `export const hosts = hostsFor([domains], ${hostsData});\n`
        : `export const hosts = undefined;\n`;
    // What the runtime reads, chosen at build time: `#build/comvi.pathnames` is the matcher over
    // the map (`with-map`) or the prefix only (`no-map`), so an app without a map ships no
    // matcher and no name table.
    addTemplate({
      filename: "comvi.pathnames.mjs",
      getContents: () =>
        `export * from ${JSON.stringify(resolve(pathnames ? "./runtime/routing/with-map" : "./runtime/routing/no-map"))};\n`,
    });
    // With a map: the effective map (the app's, plus the pages the module lists) and the
    // route name table, once the pages are known. Nuxt resolves the pages inside its own
    // `routes.mjs` template, generated beside this one: this one waits for them. Pages that
    // are switched off never come: then it is written at once. A later pass
    // with another table (a page added in development) regenerates it.
    let runtimeMap: PathnamesMap | undefined;
    let tables: RouteTables = { names: [] };
    let pagesKnown!: () => void;
    const known = new Promise<void>((resolve) => (pagesKnown = resolve));
    let written: string | undefined;
    const dataContents = () =>
      `export const pathnames = ${JSON.stringify(runtimeMap ?? {})};\n` +
      `export const unprefixed = ${JSON.stringify(unprefixed)};\n` +
      `export const names = new Map(${JSON.stringify(tables.names)});\n`;
    const pagesOff = () => {
      const pages = (nuxt.options as unknown as { pages?: boolean | { enabled?: boolean } }).pages;
      return pages === false || (typeof pages === "object" && pages.enabled === false);
    };
    // The page records' paths once the module has its route table (its own clones included):
    // under domains a route rule is judged by the pages it can render.
    let pagePaths: string[] | undefined;
    const notePages = (pages: NuxtPage[]) => {
      const paths: string[] = [];
      const walk = (list: NuxtPage[], parent: string) => {
        const join = (p: string) => (p.startsWith("/") ? p : `${parent.replace(/\/$/, "")}/${p}`);
        for (const page of list) {
          if (isRedirectStub(page)) continue;
          const path = join(page.path);
          // an alias renders the same page
          paths.push(
            path,
            ...([] as unknown[])
              .concat(page.alias ?? [])
              .filter((a): a is string => typeof a === "string")
              .map(join),
          );
          walk(page.children ?? [], path);
        }
      };
      walk(pages, "/");
      pagePaths = paths;
    };
    // The final records: read in `pages:resolved` by a hook registered once every module is
    // installed, so it runs after the `pages:resolved` hooks of the other modules (Hookable runs a
    // hook's functions in the order registered). Nuxt below 3.14 has no `pages:resolved`: the
    // records are those present when this module's `pages:extend` runs, with or without a map.
    if (domains)
      nuxt.hook("modules:done", () => {
        nuxt.hook("pages:resolved", notePages);
      });
    let pagesSeen = false;
    let unresolved = () => false;
    /** For a template that needs the pages. */
    const pagesResolved = async () => {
      if (unresolved())
        throw new Error(
          "[@comvi/nuxt] `comvi.pathnames`: Nuxt resolved no pages before generating its templates (`pages:resolved` did not run). Please report this with your Nuxt version.",
        );
      await known;
    };
    const pagesDone = () => {
      pagesSeen = true;
      pagesKnown();
      if (written !== undefined && written !== dataContents())
        void updateTemplates({ filter: (t) => t.filename === "comvi.pathnames-data.mjs" });
    };
    if (pathnames) {
      addTemplate({
        filename: "comvi.pathnames-data.mjs",
        getContents: async () => {
          await pagesResolved();
          return (written = dataContents());
        },
      });
      nuxt.hook("modules:done", () => {
        if (pagesOff()) pagesKnown();
      });
    }

    // A function cannot travel through runtime config: it goes into
    // `#build/comvi.detection` as source, and the rest into runtime config.
    let localeDetection: ResolvedLocaleDetection | false = false;
    let resolveAcceptLanguage: ResolveAcceptLanguage | undefined;
    if (routing.localeDetection) {
      ({ resolveAcceptLanguage, ...localeDetection } = routing.localeDetection);
    }

    // Routing travels in a generated module, `#build/comvi.routing` (`#comvi/routing` in Nitro),
    // baked at build like the route table: the runtime cannot disagree with the build.
    const routingData = withoutUndefined({
      locales: localeCodes,
      localeObjects,
      defaultLocale: options.defaultLocale,
      localePrefix: routing.localePrefix,
      localePrefixes,
      head: options.head,
      localeCookie: routing.localeCookie,
      localeDetection,
      trailingSlash: options.trailingSlash,
      redirectStatusCode: options.redirectStatusCode,
      // `comvi.alternateLinks.origin`: `useLocaleHead()`'s origin when it is given none
      origin: typeof links === "object" ? links.origin : undefined,
    });
    const routingContents = () => `export const routing = ${JSON.stringify(routingData)};\n`;
    addTemplate({ filename: "comvi.routing.mjs", getContents: routingContents });

    const detectionContents = () => detectionTemplate(resolveAcceptLanguage);
    addTemplate({ filename: "comvi.detection.mjs", getContents: detectionContents });

    // The data of `createI18n` both sides start from, and the app's options factory. The
    // same source for the Vue app (client and server builds) and for Nitro.
    const data = withoutUndefined({
      timeZone: options.timeZone,
      fallbackLocale: options.fallbackLocale,
      namespaces: options.namespaces,
      formats: options.formats,
      messages: options.messages,
    });
    // The factory gets `{ catalogs }`; with `comvi.catalogs`, the instance gets their loader
    // unless the factory returns one. Without an options file or `comvi.catalogs`, the module
    // is what it was before the option.
    const optionsContents = () =>
      (optionsFile
        ? `import factory from ${JSON.stringify(optionsFile)};\n` +
          `if (typeof factory !== "function") throw new TypeError("[@comvi/nuxt] comvi.i18n must default-export defineI18nOptions((event) => options).");\n` +
          (catalogs ? "" : `export const options = (event) => factory(event, { catalogs: {} });\n`)
        : catalogs
          ? `const factory = () => ({});\n`
          : `export const options = () => ({});\n`) +
      (catalogs
        ? catalogsSource(scan()) +
          `export const options = (e) => { const o = factory(e, { catalogs }) ?? {}; return o.loader ? o : { ...o, loader }; };\n`
        : "") +
      `export const config = ${JSON.stringify(data)};\n`;
    addTemplate({ filename: "comvi.options.mjs", getContents: optionsContents });

    // `comvi.i18n` is part of the entry, so a loader of `() => import("./locales/uk.json")`
    // makes each catalog a dynamic import of the entry, and Nuxt writes `<link rel="prefetch">`
    // for every one (it takes out only its own pages and components): each visitor would
    // download every locale. A page's `import(`./locales/${locale}.json`)` does the same on that
    // page. Every `.json` chunk loaded with `import()`, and imported statically by nothing,
    // loses its hints; it is still built and loads when it is needed. Both halves: the
    // renderer builds hints from `dynamicImports` (Nuxt takes its pages out there), and it
    // drops a chunk whose `prefetch` is false. Vite's manifest only: webpack's keys are output
    // files, so it has no `.json` key.
    if (!nuxt.options.dev)
      nuxt.hook("build:manifest", (manifest) => {
        const chunks = Object.values(manifest);
        // Collected once: a check per catalog over every chunk grows with their product.
        const imported = new Set(chunks.flatMap((chunk) => chunk.imports ?? []));
        const catalogs = new Set(
          Object.keys(manifest).filter(
            (id) => id.endsWith(".json") && manifest[id]!.isDynamicEntry && !imported.has(id),
          ),
        );
        for (const chunk of chunks)
          if (chunk.dynamicImports)
            chunk.dynamicImports = chunk.dynamicImports.filter((id) => !catalogs.has(id));
        for (const id of catalogs) manifest[id]!.prefetch = manifest[id]!.preload = false;
      });

    // The same two modules for the Nitro build, which `useTranslation(event)` imports:
    // nuxt's `impound` plugin refuses a `#build/*` specifier in the Nitro graph, and
    // Nitro's own virtual modules are how generated code reaches that build.
    (
      nuxt as unknown as {
        hook(
          name: "nitro:config",
          fn: (nitroConfig: { virtual?: Record<string, string | (() => string)> }) => void,
        ): void;
      }
    ).hook("nitro:config", (nitroConfig) => {
      // No page rendered once for every host under domains (what the config shows)
      checkStatic(nitroConfig as Parameters<typeof checkStatic>[0], domains, !pagesOff() && []);
      nitroConfig.virtual = {
        ...nitroConfig.virtual,
        "#comvi/detection": detectionContents,
        "#comvi/options": optionsContents,
        "#comvi/routing": routingContents,
        "#comvi/hosts": nitroHostsContents,
      };
    });

    // Under domains, Nitro's FINAL options are checked again just before its build: a later
    // module's `nitro:config` or `nitro:init`, and inline `defineRouteRules` (Nuxt hands those to
    // Nitro after it is created). A page a prerender renders all the same answers
    // `PRERENDER_REFUSED` (use-hosts): Nitro would log it and go on (`failOnError` is off by
    // default); the build stops instead.
    type NitroLike = {
      options: Parameters<typeof checkStatic>[0] & { static?: boolean };
      hooks: { hook(name: string, fn: (arg: never) => void): void };
    };
    // The page records' paths, once Nuxt has them (the module's own clones included, and the
    // final records of `pages:resolved` where Nuxt has that hook): a page under `/api` or `/_…`
    // keeps a shared render off its segment, a page with a dynamic first segment off every
    // segment. With pages switched off no render is shared.
    if (domains)
      (nuxt as unknown as { hook(name: "nitro:init", fn: (nitro: NitroLike) => void): void }).hook(
        "nitro:init",
        (nitro) => {
          nitro.hooks.hook("build:before", () =>
            checkStatic(nitro.options, domains, !pagesOff() && (pagePaths ?? [])),
          );
          nitro.hooks.hook(
            "prerender:done",
            ({
              failedRoutes,
            }: {
              failedRoutes: { route: string; error?: { statusMessage?: string } }[];
            }) => checkPrerendered(failedRoutes, "comvi domain_static", !!nitro.options.static),
          );
        },
      );

    addPlugin({ src: resolve("./runtime/plugin"), mode: "all" });

    // Explicit, so Nuxt generates stable #imports types for published package consumers.
    // `useI18n` and `useFormat` are `@comvi/vue`'s own, re-exported as they are.
    addImports([
      { name: "useI18n", from: resolve("./runtime/composables/useI18n") },
      { name: "useFormat", from: resolve("./runtime/composables/useI18n") },
      { name: "useLocaleHead", from: resolve("./runtime/composables/useLocaleHead") },
      { name: "useLocaleParams", from: resolve("./runtime/composables/useLocaleParams") },
      { name: "useLocalePath", from: resolve("./runtime/composables/useLocalePath") },
      { name: "useLocaleRoute", from: resolve("./runtime/composables/useLocaleRoute") },
      { name: "useLocales", from: resolve("./runtime/composables/useLocales") },
      { name: "useSwitchLocalePath", from: resolve("./runtime/composables/useSwitchLocalePath") },
    ]);

    addComponent({ name: "T", filePath: resolve("./runtime/components/T"), export: "default" });
    addComponent({
      name: "NuxtLinkLocale",
      filePath: resolve("./runtime/components/NuxtLinkLocale"),
      export: "default",
    });

    addServerImports([
      { name: "useTranslation", from: resolve("./runtime/server/utils/useTranslation") },
    ]);
    // Ends every server instance of a request with the request, through three request-end
    // hooks: after the response, when its handler threw, or when the connection closed.
    addServerPlugin(resolve("./runtime/server/plugins/comvi"));

    // The first route middleware of every navigation: it notes the navigation the router began
    // last, which the i18n middleware (after the app's own) reads. Before the app's own global
    // middleware and before Nuxt's `validate` (a page's `validate` may await), which Nuxt puts
    // first in the same hook: so this hook is registered once every module is installed, Nuxt's
    // own included, and runs after theirs (Hookable runs a hook's functions in the order
    // registered).
    nuxt.hook("modules:done", () => {
      // What only a server's middleware does otherwise (`static-site.ts`). With `domains` the
      // host decides, and a static build stops.
      const staticRouting = {
        ...routing,
        trailingSlash: options.trailingSlash,
        localePrefixes,
      };
      const router = nuxt.options.router as { options?: { hashMode?: boolean } } | undefined;
      if (domains) {
        // nothing to add
      } else if (nuxt.options.ssr === false) {
        const { localeCookie } = routing;
        const shell = {
          ...staticRouting,
          // as the app writes it (`runtime/utils/cookie.ts`)
          localeCookie: localeCookie && {
            ...localeCookie,
            secure: localeCookie.secure && (!nuxt.options.dev || localeCookie.sameSite === "none"),
          },
        };
        // In hash mode every page is on the root path.
        if (shellScript(shell, pathnames) && !router?.options?.hashMode)
          addServerPlugin(
            addTemplate({
              filename: "comvi/first-visit.mjs",
              write: true,
              getContents: async () => {
                if (pathnames) await pagesResolved();
                const script = shellScript(shell, pathnames && (runtimeMap ?? {}));
                return (
                  `export default (nitro) => nitro.hooks.hook("render:html", (html) => {\n` +
                  `  html.bodyAppend.push(${JSON.stringify(`<script>${script}</script>`)});\n});\n`
                );
              },
            }).dst,
          );
      } else if (!nuxt.options.dev)
        (nuxt as unknown as { hook(name: string, fn: (nitro: StaticNitro) => void): void }).hook(
          "nitro:init",
          (nitro) =>
            staticSite(nitro, {
              routing: staticRouting,
              unprefixed,
              pathnames: () => runtimeMap,
            }),
        );
      nuxt.hook("app:resolve", (app) => {
        app.middleware.unshift({
          name: "comvi-start",
          path: resolve("./runtime/middleware/start.global"),
          global: true,
        });
      });
      // The app's `routeRules` redirects in a client navigation, as Nitro answers them on a
      // server: before any middleware of the app and before the module's own redirects, which
      // could go elsewhere. Nuxt's middleware for them runs after the module's, so it is run once
      // more, right after the module's first one, where no navigation has waited yet
      // (`runtime/route-rules.ts`). Only an app with such a rule gets it, or one whose pages may
      // name rules (`defineRouteRules`), which Nuxt reads after this hook. Nuxt adds its
      // middleware after `modules:done`: this hook is registered at `ready`.
      // Nuxt's records for these rules are marked: the middleware must not take one for a page.
      nuxt.hook("pages:extend", (pages: NuxtPage[]) => {
        for (const page of pages)
          if (isRedirectStub(page)) page.meta = { ...page.meta, comviStub: true };
      });
      nuxt.hook("ready", () => {
        nuxt.hook("app:resolve", ({ middleware }) => {
          const nuxtRules = middleware.find((entry) => entry.name === "manifest-route-rule");
          // As Nuxt reads them: a server builder may have no Nitro (`@nuxt/vite-server`).
          const nitro = (nuxt as { _nitro?: { options: { routeRules: object } } })._nitro;
          const rules: { redirect?: unknown }[] = Object.values(
            (nitro ? nitro.options : nuxt.options).routeRules ?? {},
          );
          const inline = (nuxt.options.experimental as { inlineRouteRules?: boolean } | undefined)
            ?.inlineRouteRules;
          if (!nuxtRules || !(inline || rules.some((rule) => rule.redirect))) return;
          const dir = join(nuxt.options.buildDir, "comvi");
          const file = join(dir, "route-rules.mjs");
          mkdirSync(dir, { recursive: true });
          writeFileSync(
            file,
            `import rules from ${JSON.stringify(nuxtRules.path)};\n` +
              `import { rulesFirst } from ${JSON.stringify(resolve("./runtime/route-rules"))};\n` +
              `export default rulesFirst(rules);\n`,
          );
          const first = middleware.findIndex((entry) => entry.name === "comvi-start");
          middleware.splice(first + 1, 0, { name: "comvi-route-rules", path: file, global: true });
        });
      });
    });
    addRouteMiddleware({
      name: "comvi",
      path: resolve("./runtime/middleware/i18n.global"),
      global: true,
    });
    // `definePageMeta({ localeParams })`: after the middleware above, which decides the locale
    // and the redirects.
    addRouteMiddleware({
      name: "comvi-locale-params",
      path: resolve("./runtime/middleware/locale-params.global"),
      global: true,
    });
    // As `validate` and `middleware` of `definePageMeta`: a composable works after an `await`.
    const transforms = nuxt.options.optimization?.asyncTransforms;
    if (transforms)
      transforms.objectDefinitions = {
        ...transforms.objectDefinitions,
        definePageMeta: [...(transforms.objectDefinitions?.definePageMeta ?? []), "localeParams"],
      };

    nuxt.options.build.transpile.push(resolve("./runtime"));
    nuxt.options.build.transpile.push("@comvi/vue", "@comvi/core");

    nuxt.options.vite = nuxt.options.vite || {};
    nuxt.options.vite.optimizeDeps = nuxt.options.vite.optimizeDeps || {};
    nuxt.options.vite.optimizeDeps.include = nuxt.options.vite.optimizeDeps.include || [];
    nuxt.options.vite.optimizeDeps.include.push("@comvi/vue", "@comvi/core");

    const localePrefix = routing.localePrefix;
    const defaultLocale = options.defaultLocale;

    // Map records case-sensitive: Nuxt drops a page's own `sensitive` key, so the router option
    // `routes` (through `pages:routerOptions`) sets it, chaining a `routes` an earlier options
    // file defines. The same option gives the router a record for each transit prefix.
    const transit = transitHeads({
      locales: localeCodes,
      defaultLocale,
      localePrefix,
      localePrefixes,
      domains,
    }).map(transitPath);
    if (pathnames || transit.length) {
      (
        nuxt as unknown as { hook(name: string, fn: (ctx: RouterOptionsContext) => void): void }
      ).hook("pages:routerOptions", (ctx) => {
        const files = ctx.files.map((f) => f.path);
        const dir = join(nuxt.options.buildDir, "comvi");
        const file = join(dir, "router.options.mjs");
        mkdirSync(dir, { recursive: true });
        writeFileSync(
          file,
          routerOptionsSource(files, !!pathnames, transit, resolve("./runtime/transit")),
        );
        ctx.files.push({ path: file, optional: true });
      });
    }

    if (pathnames) {
      // The map's route table is built where the pages are final, `definePageMeta` included
      // (the rule @nuxtjs/i18n 10.2.1 follows, `dist/module.mjs`): after Nuxt
      // has applied the page meta (`pages:resolved`, under `scanPageMeta: "after-resolve"`, the
      // default of Nuxt 4), else in `pages:extend`, which Nuxt calls after the meta it scans
      // (`scanPageMeta: true`). With scanning switched off a page's
      // `name`, `path`, `alias` or `redirect` from `definePageMeta` is applied at runtime over
      // every clone: a build error (`page_meta`).
      const experimental = (nuxt.options as unknown as { experimental?: Record<string, unknown> })
        .experimental;
      checkExperimental(experimental);
      // By capability, not by the option alone: Nuxt has `pages:resolved` (with
      // "after-resolve") from 3.14.
      const version = (nuxt as unknown as { _version?: string })._version ?? "4.0.0";
      const [major = 4, minor = 0] = version.split(".").map(Number);
      const scan = experimental?.scanPageMeta;
      const resolved = scan === "after-resolve" && (major > 3 || minor >= 14);
      // Nuxt resolves the pages (and runs `pages:resolved`) before it generates any template:
      // if they are not known when the data template is generated, that hook did not run, and
      // the build fails instead of waiting forever. Pages switched off resolve it themselves.
      if (resolved) unresolved = () => !pagesSeen && !pagesOff();
      const state: GenerateState = {};
      nuxt.hook(resolved ? "pages:resolved" : "pages:extend", (pages: NuxtPage[]) => {
        try {
          if (!scan) checkPageMeta(pages);
          ({ map: runtimeMap, tables } = generateRoutes(
            pages,
            {
              pathnames,
              locales: localeCodes,
              defaultLocale,
              localePrefix,
              localePrefixes,
              domains,
            },
            state,
          ));
        } catch (error) {
          // Nuxt may run this inside its own `routes.mjs` template and report only "Could not
          // compile template": the message is printed here first.
          console.error((error as Error).message);
          throw error;
        }
        notePages(pages);
        pagesDone();
      });
    } else {
      extendPages((pages) => {
        const localizedPages: NuxtPage[] = [];

        // a clone's path carries the locale's prefix; its name keeps the code.
        const withLocalePrefix = (path: string, locale: string): string => {
          const head = `/${prefixOf(locale, localePrefixes)}`;
          if (path === "/") {
            return head;
          }
          // Child route paths are often relative (e.g. "settings"); only absolute route
          // paths get locale prefixes. A leading `//` is a protocol-relative URL.
          if (path.startsWith("/") && !path.startsWith("//")) {
            return `${head}${path}`;
          }
          return path;
        };

        /**
         * Drop a locale prefix the path already carries, so a hand-written
         * `alias: "/de/already"` clones to `/en/already` instead of `/en/de/already`.
         * Segment-based, like the runtime stripper: `/enter` keeps its leading `en`.
         */
        const withoutLocalePrefix = (path: string): string => {
          for (const locale of localeCodes) {
            const head = prefixOf(locale, localePrefixes);
            if (path === `/${head}`) {
              return "/";
            }
            if (path.startsWith(`/${head}/`)) {
              return path.slice(head.length + 1);
            }
          }
          return path;
        };

        /**
         * An alias is an extra path the SAME record answers on: absolute ones are
         * re-prefixed for this locale, relative child aliases stay relative, external
         * ones are left alone.
         */
        const localizeAlias = (alias: NuxtPage["alias"], locale: string): NuxtPage["alias"] => {
          const localizeEntry = (entry: string): string =>
            withLocalePrefix(withoutLocalePrefix(entry), locale);
          if (typeof alias === "string") {
            return localizeEntry(alias);
          }
          return alias?.map(localizeEntry);
        };

        /**
         * A string or `path` redirect target is rewritten like any path; a `name`
         * location is retargeted at the clone of the same locale. A function redirect
         * and a name no cloned page defines stay untouched.
         */
        const localizeRedirect = (
          redirect: NuxtPage["redirect"],
          locale: string,
          clonedNames: ReadonlySet<string>,
        ): NuxtPage["redirect"] => {
          // the pathname is re-prefixed, its `?query` and `#fragment` kept as written
          const localizeTarget = (target: string): string => {
            const cut = target.search(/[?#]/);
            const path = cut < 0 ? target : target.slice(0, cut);
            return (
              withLocalePrefix(withoutLocalePrefix(path), locale) +
              (cut < 0 ? "" : target.slice(cut))
            );
          };
          if (typeof redirect === "string") {
            return localizeTarget(redirect);
          }
          if (typeof redirect === "object" && redirect !== null) {
            if ("path" in redirect && typeof redirect.path === "string") {
              return { ...redirect, path: localizeTarget(redirect.path) };
            }
            if (
              "name" in redirect &&
              typeof redirect.name === "string" &&
              clonedNames.has(redirect.name)
            ) {
              return { ...redirect, name: `${redirect.name}___${locale}` };
            }
          }
          return redirect;
        };

        const collectNames = (pageList: NuxtPage[], into: Set<string>): Set<string> => {
          for (const page of pageList) {
            if (page.name) {
              into.add(page.name);
            }
            if (page.children) {
              collectNames(page.children, into);
            }
          }
          return into;
        };

        const clonePageWithPrefix = (
          page: NuxtPage,
          locale: string,
          clonedNames: ReadonlySet<string>,
        ): NuxtPage => {
          return {
            ...page,
            path: withLocalePrefix(page.path, locale),
            name: page.name ? `${page.name}___${locale}` : undefined,
            alias: localizeAlias(page.alias, locale),
            redirect: localizeRedirect(page.redirect, locale, clonedNames),
            children: page.children?.map((child) =>
              clonePageWithPrefix(child, locale, clonedNames),
            ),
          };
        };

        checkLocalePages(pages);
        const rootPages = pages.slice();
        // No page begins with a locale's prefix (the map's branch checks in generateRoutes),
        // under `never` too: the middleware redirects such a URL away, so the page never opens
        checkPrefixHeads(rootPages, heads, localePrefix === "never");
        if (localePrefix === "never") return notePages(pages);
        const clonedNames = collectNames(rootPages, new Set<string>());

        // The table, by the core's policy (`prefixUse`): a prefixed clone for
        // every locale whose URL may carry its prefix (1 or 2: the default under
        // `prefix-and-default` has both), the source records kept unless the default's URL
        // must carry it (`always`).
        for (const locale of localeCodes) {
          // the table does not depend on the host, so with domains every locale has its
          // prefixed clones (`/fr/…` reaches the middleware on any host).
          if (
            domains
              ? hasPrefixes(localePrefix)
              : prefixUse(localePrefix, locale === defaultLocale) !== 0
          ) {
            for (const page of rootPages) {
              localizedPages.push(clonePageWithPrefix(page, locale, clonedNames));
            }
          }
        }

        pages.push(...localizedPages);

        if (prefixUse(localePrefix, true) === 1 && rootPages.length > 0) {
          // Only prefixed routes may exist.
          for (let i = pages.length - 1; i >= 0; i--) {
            if (rootPages.includes(pages[i]!)) {
              pages.splice(i, 1);
            }
          }
        }
        notePages(pages);
      });
    }
  },
});

export default comviNuxtModule;
