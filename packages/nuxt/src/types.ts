import type { H3Event } from "h3";
import type { I18nOptions } from "@comvi/core";
import type { CdnFallback } from "@comvi/core/cdn";

/**
 * The shared schema's modes (the core's one list). `prefix-and-default`: the default locale
 * answers with and without its prefix; its unprefixed URL is the public one.
 */
export type { LocalePrefixMode } from "./runtime/_vendor/locale-routing";
import type { LocalePrefixMode } from "./runtime/_vendor/locale-routing";

export interface LocaleObject {
  /** Locale code (e.g., "en", "de") */
  code: string;
  /** Display name (e.g., "English", "Deutsch") */
  name?: string;
  /** Language direction; default: the direction of the locale on screen */
  dir?: "ltr" | "rtl";
  /**
   * The BCP 47 language tag for `<html lang>` and `og:locale` (e.g. "en-US"); default: the
   * code. `hreflang` is always the code.
   */
  language?: string;
}

// The routing options are ONE schema, shared with `@comvi/next` through the
// vendored locale-routing source: same names, same shapes, same defaults, the
// cookie name `comvi_locale` included. Type-only, 0 B.
export type {
  LocaleCookieConfig,
  LocaleCookieOptions,
  LocaleDetectionConfig,
  LocaleDetectionSource,
  ResolveAcceptLanguage,
  ResolvedLocaleCookie,
} from "./runtime/_vendor/locale-routing";
import type {
  DomainConfig as SharedDomainConfig,
  LocaleCookieConfig,
  LocaleDetectionConfig,
  PathnamesMap,
  ResolvedLocaleDetection as SharedResolvedLocaleDetection,
  ResolvedLocaleCookie,
} from "./runtime/_vendor/locale-routing";

/**
 * A `comvi.domains` entry. Next's per-domain `localePrefix` is not one of its keys: the module
 * has one prefix mode, `comvi.localePrefix`.
 */
export type DomainConfig = Omit<SharedDomainConfig, "localePrefix">;

/**
 * `comvi` in `nuxt.config`: data only, written once. The functions (loader, `onError`,
 * `missing`, plugins) live in `comvi.i18n.ts` ({@link I18nOptionsFactory}).
 */
export interface NuxtI18nOptions {
  /**
   * Supported locales: codes, or {@link LocaleObject}s with metadata.
   * @example ['en', 'de', 'uk']
   */
  locales: (string | LocaleObject)[];

  /**
   * The locale of a URL or request that names no supported one. Required.
   */
  defaultLocale: string;

  /**
   * - 'always': every URL carries the locale (`/en/about`, `/de/about`)
   * - 'as-needed': all but the default locale's (`/about`, `/de/about`)
   * - 'never': no URL does; the cookie, then `localeDetection`, decides
   * - 'prefix-and-default': as 'as-needed', and the default locale also answers with its prefix
   *   (`/en/about`, 200); links, canonical and hreflang stay unprefixed
   * @default 'as-needed'
   */
  localePrefix?: LocalePrefixMode;

  /**
   * Write `<html lang dir>` from the locale on screen, on the server render and on every
   * switch. `lang` is the locale's `language` (or its code), `dir` its declared `dir` (or the
   * locale's direction). Set `false` to own these attributes yourself.
   * @default true
   */
  head?: boolean;

  /**
   * The locale cookie: a name, its options, or `false` to persist nothing.
   * @default 'comvi_locale'
   */
  localeCookie?: LocaleCookieConfig;

  /** Where a URL that names no locale reads it from, or `false` for none. */
  localeDetection?: LocaleDetectionConfig | false;

  /**
   * Every URL the module makes (links, the language switch, canonical and hreflang, every
   * redirect of the route middleware) ends with one `/` (`true`) or none (`false`). The root
   * is `/de/` under `true`; a last segment with a dot (`/v1.2`) keeps no slash. The middleware
   * never redirects a request for its slash alone: both spellings are the same page.
   * Unset: the slash as the link was written.
   */
  trailingSlash?: boolean;

  /**
   * Domains per locale: each serves its `locales`, its `defaultLocale` without a prefix. A
   * locale on another domain is linked absolutely, on its home (the domain where it is the
   * default, else the first that lists it); canonical and hreflang always name the home. An
   * unknown host works as without domains. `nuxt generate` cannot use them (a static site has no
   * host to choose by).
   * @example [{ domain: "example.com", defaultLocale: "en", locales: ["en"] }, { domain: "example.de", defaultLocale: "de", locales: ["de"] }]
   */
  domains?: DomainConfig[];

  /**
   * Read the host from `X-Forwarded-Host` (its first value) instead of `Host`: only behind a proxy
   * that sets it, or a client could choose the domain of a redirect.
   * @default false
   */
  trustForwardedHost?: boolean;

  /**
   * The `Link` header (Google's localized versions: one `rel="alternate"; hreflang` per locale and
   * `x-default`) on every page response the route middleware lets through on the server; never on
   * its redirect or its own 404. Without `domains` it needs the app's origin, `{ origin:
   * "https://example.com" }`: the header is never built from a request header. With `domains`,
   * `true`: each URL is on its locale's home. Off by default.
   */
  alternateLinks?: boolean | { origin: string };

  /**
   * Custom URL prefixes by locale code: the prefix a locale's URLs carry in place of its code.
   * One segment after `/`, unique, not another locale's code. The cookie, `hreflang` and route
   * names keep the code. Under `localePrefix: "never"` accepted and inert.
   * @example { "en-GB": "/uk" }
   */
  localePrefixes?: Record<string, string>;

  /**
   * The HTTP status of a routing redirect whose locale the URL itself names (its prefix, or the
   * default locale a path without one is) and that writes no cookie: 301, 302, 303, 307 or 308.
   * Every other routing redirect is 307: a locale from the cookie, a header or the query may
   * change on the next visit, and a cached permanent redirect would keep the old answer.
   * @default 307
   */
  redirectStatusCode?: 301 | 302 | 303 | 307 | 308;

  /**
   * Localized pathnames: a page's path (its file's route, the key) and its path in each locale
   * that renames it. A translation renames literal segments only; `[name]`, `[[name]]` and
   * `[...name]` keep their place and name.
   * @example { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } }
   */
  pathnames?: PathnamesMap;

  /**
   * The time zone both the server and the browser format dates in. Required: a server
   * and a browser in different zones render the same date differently.
   * @example 'UTC'
   */
  timeZone: string;

  /**
   * Fallback locale(s) of a missing translation, core's `fallbackLocale`. Applies only
   * when set.
   */
  fallbackLocale?: I18nOptions["fallbackLocale"];

  /**
   * The COMPLETE set of namespaces loaded at start and held for the app's life (core's
   * `namespaces`). Omitted: `["default"]`. A list replaces that default rather than adding to
   * it: `["account"]` does not load `default` (list both), and `[]` loads nothing at start.
   */
  namespaces?: readonly string[];

  /** Named number and date formats, core's `formats`. */
  formats?: I18nOptions["formats"];

  /**
   * Inline catalogs of the `default` namespace by locale, nested or flat (core's
   * `messages`). They are compiled into the app bundle; files and a loader in
   * `comvi.i18n.ts` are the scalable path.
   * @example { en: { greeting: "Hello" }, de: { greeting: "Hallo" } }
   */
  messages?: I18nOptions["messages"];

  /**
   * Local JSON catalogs the module loads by itself: it imports each namespace and locale in the
   * directory with a dynamic import of its own (a chunk per catalog, fetched when first needed)
   * and gives the instance a loader over them. A `loader` that `comvi.i18n.ts` returns wins;
   * the same map is its factory's `catalogs`, e.g. the CDN's `fallback`.
   * @example { dir: "./i18n/locales" }
   */
  catalogs?: NuxtI18nCatalogs;

  /**
   * The options file, default-exporting `defineI18nOptions((event) => options)`. Unset: the
   * module looks for `./comvi.i18n.*` under `srcDir`, then `rootDir`.
   * @example './comvi.i18n.ts'
   */
  i18nModule?: string;

  /**
   * Typed translations: the module writes a declaration from local JSON catalogs before
   * the app is type-checked (`nuxt prepare`, `nuxt typecheck`, `nuxt build`) and keeps it
   * current in `nuxt dev`. Unset: nothing is generated. Needs Nuxt 3.21.11+ or 4.6.0+: on an
   * older Nuxt the module's setup fails.
   * @example { from: "./i18n/locales" }
   */
  types?: NuxtI18nTypes;
}

/** `comvi.types`: the options of `@comvi/vite-plugin`, with Nuxt's defaults for `out` and `sourceLocale`. */
export interface NuxtI18nTypes {
  /**
   * The catalogs: a directory of JSON files (`<locale>.json` is the `default` namespace,
   * `<namespace>/<locale>.json` the others), or a wire schema v2 file such as
   * `.comvi/schema.json` from `comvi pull`. Resolved against the project's `rootDir`.
   */
  from: string;
  /**
   * The declaration file to write, resolved against `rootDir`. The default is next to the
   * tsconfigs Nuxt generates (`typesDir`, else `buildDir`); the module adds the file to
   * them either way.
   * @default '.nuxt/types/comvi.d.ts'
   */
  out?: string;
  /** The locale the types come from. @default the module's `defaultLocale` */
  sourceLocale?: string;
  /** Maps a file to its locale and namespace. @default '{namespace}/{languageTag}.json' */
  fileTemplate?: string;
  /**
   * The module the declaration augments. By default the Comvi package the app's
   * `package.json` declares (`@comvi/nuxt` in a Nuxt app).
   */
  augment?: string;
}

/** `comvi.catalogs`: a directory of JSON catalogs, in the layout `comvi pull` writes. */
export interface NuxtI18nCatalogs {
  /**
   * The directory: `<locale>.json` is the `default` namespace, `<namespace>/<locale>.json` the
   * others. Resolved against the project's `rootDir`.
   */
  dir: string;
  /** Maps a file to its locale and namespace. @default '{namespace}/{languageTag}.json' */
  fileTemplate?: string;
}

/**
 * What `comvi.i18n.ts` gives the instance: its functions. Data (locales, catalogs,
 * formats, the time zone) are `comvi` options in `nuxt.config`.
 */
export type NuxtI18nFileOptions = Pick<I18nOptions, "loader" | "onError" | "missing" | "plugins">;

/**
 * The default export of `comvi.i18n.ts`. Called once per instance: with the request's H3
 * event on a server (the page render, `useTranslation(event)`), with `undefined` in the
 * browser. The file is bundled for the browser, the Vue server build and Nitro, so it
 * uses no Nuxt app composable: what it needs of the request it takes from `event`
 * (`event?.$fetch ?? $fetch` forwards the user's cookies).
 */
export type I18nOptionsFactory = (
  event: H3Event | undefined,
  context?: I18nOptionsContext,
) => NuxtI18nFileOptions;

/**
 * The second argument of the `comvi.i18n.ts` factory. The module always passes it; it is
 * optional in {@link I18nOptionsFactory} so a call with the event alone still type-checks.
 */
export interface I18nOptionsContext {
  /**
   * The catalogs of `comvi.catalogs.dir`, keyed as `cdn()`'s `fallback`:
   * `"<locale>:<namespace>"` for every catalog, the `default` namespace included. Each returns
   * the catalog. Empty without `comvi.catalogs`.
   */
  readonly catalogs: Readonly<Record<string, CdnFallback>>;
}

/**
 * `localeDetection` as the module bakes it into the build (`#build/comvi.routing`): the shared
 * normalized shape without `resolveAcceptLanguage`, which travels as source in
 * `#build/comvi.detection` instead.
 */
export type ResolvedLocaleDetection = Omit<SharedResolvedLocaleDetection, "resolveAcceptLanguage">;

/**
 * `#build/comvi.routing` (`#comvi/routing` in Nitro): the routing options as the module bakes them
 * at build, read by the module's runtime. Internal: not exported from the module root.
 */
export interface RoutingData {
  locales: string[];
  localeObjects: Record<string, LocaleObject>;
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  /** `comvi.localePrefixes` where the mode has prefixes; absent: the codes. */
  localePrefixes?: Record<string, string>;
  head?: boolean;
  localeCookie: ResolvedLocaleCookie | false;
  localeDetection: ResolvedLocaleDetection | false;
  /** `comvi.trailingSlash`; absent: as written. */
  trailingSlash?: boolean;
  /** `comvi.redirectStatusCode`; absent: 307. */
  redirectStatusCode?: 301 | 302 | 303 | 307 | 308;
  /** `comvi.alternateLinks.origin`, normalized; absent without it. */
  origin?: string;
}

declare module "@nuxt/schema" {
  interface NuxtConfig {
    /**
     * Partial: a layer sets part of the options and Nuxt merges the layers; the
     * module's build checks what the merged options must have (`timeZone`).
     */
    comvi?: Partial<NuxtI18nOptions>;
  }
  interface NuxtOptions {
    comvi?: NuxtI18nOptions;
  }
}
