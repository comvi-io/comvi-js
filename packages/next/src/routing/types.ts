import type { UrlObject } from "url";
import type { LocaleCookieConfig } from "../middleware/types";

/**
 * Where a URL carries the locale's prefix. `prefix-and-default` is the fourth value: an
 * exhaustive `switch` over this union needs its case.
 */
export type LocalePrefixMode = "always" | "as-needed" | "never" | "prefix-and-default";

/**
 * A different URL path per locale, written as readable text: the key is the page's path
 * in the app, each value its path in that locale (`/über-uns`, not `/%C3%BCber-uns`).
 * A key is the page's folder path (`[slug]`, `[...path]`, `[[...path]]` included); a value
 * keeps the key's shape and renames its literal segments only (`/blog/[slug]` →
 * `/artikel/[slug]`). `false` takes a page out of i18n (`"/admin": false`) or a locale out
 * of a page (`{ de: false }`).
 * @example { '/about': { de: '/ueber-uns', uk: '/про-нас' }, '/blog/[slug]': { de: '/artikel/[slug]' } }
 */
export type Pathnames<T extends string = string> = Record<
  string,
  Partial<Record<T, string | false>> | false
>;

/**
 * One entry of `domains`: a host and the locales it serves.
 */
export interface DomainConfig<T extends string = string> {
  /**
   * The host, with a port where it is not the scheme's own: `example.de`, `localhost:3001`. No
   * scheme, no path; compared with the request's `Host` exactly, port included, without case.
   */
  domain: string;
  /** The locale without a prefix on this domain; one of its `locales`. */
  defaultLocale: T;
  /** The locales this domain serves, its `defaultLocale` among them. */
  locales: readonly T[];
  /**
   * This domain's own prefix mode, in place of the routing's `localePrefix` for every URL on
   * this domain: links, `getPathname`, redirects, the switcher, canonical and hreflang (as
   * next-intl's per-domain `localePrefix`). The `localePrefixes` stay the routing's.
   * @default the routing's `localePrefix`
   */
  localePrefix?: LocalePrefixMode;
}

/**
 * A routing plugin: what one of `@comvi/next`'s plugin calls returns, for `use` (`domains()`
 * from the root; `alternateLinks()` from `@comvi/next/middleware` and `/proxy`). No other value
 * is accepted.
 */
export interface RoutingPlugin {
  /** Opaque: only the package's own values have it. */
  readonly [routingPlugin]: true;
}
declare const routingPlugin: unique symbol;

/**
 * What `defineRouting()` takes: the locales, the default, how URLs carry them and the routing's
 * plugins (`use`). Plain data the middleware, the server and the browser share.
 *
 * @typeParam T - Union type of supported locale strings (e.g., 'en' | 'uk' | 'de')
 */
export interface RoutingConfig<T extends string = string> {
  locales: readonly T[];
  defaultLocale: T;
  /**
   * Locale prefix mode:
   * - 'always': All routes have locale prefix (/en/about, /de/about)
   * - 'as-needed': Only non-default locales have prefix (/about for en, /de/about for de)
   * - 'never': No locale prefixes (cookie/header; a `pathnames` slug of one locale when no cookie decides)
   * - 'prefix-and-default': as 'as-needed', and the default locale ALSO answers with its prefix
   *   (`/en/about` and `/about` are both 200); links, canonical and hreflang stay unprefixed
   * @default 'as-needed'
   */
  localePrefix?: LocalePrefixMode;
  /**
   * The locale cookie: a name, its attributes, or `false` to persist nothing.
   * @default 'comvi_locale'
   */
  localeCookie?: LocaleCookieConfig;
  /**
   * Checked by `defineRouting` in development and during `next build` (never at production
   * runtime), and by `createMiddleware` in development: a key or value that breaks the
   * grammar, or a map that gives one URL two pages, throws, naming the entries. In
   * production a map passed to `createMiddleware` without `defineRouting` is not checked.
   */
  pathnames?: Pathnames<T>;
  /**
   * A custom URL prefix per locale, one segment after `/` (`{ "en-GB": "/uk" }`): every URL of
   * the locale carries it in place of the code (`/uk/about`). The cookie, the `[locale]` folder,
   * hreflang and `useLocale()` keep the CODE. A code that has a custom prefix is no prefix
   * (`/en-GB/about` goes as written). Ignored under `localePrefix: "never"`.
   */
  localePrefixes?: Partial<Record<T, string>>;
  /**
   * One host per group of locales: `[{ domain: "example.de",
   * defaultLocale: "de", locales: ["de"] }, …]`. Every locale is served by a domain; a locale's
   * home is the domain where it is the default, else the first that lists it. Needs the
   * `domains` plugin in `use`. An unknown host is served as without domains.
   */
  domains?: readonly DomainConfig<T>[];
  /**
   * The behaviour an app opts into, imported (only what is imported ships): `use: [domains()]`
   * with `domains` from `@comvi/next`. `createMiddleware` adds its own
   * (`use: [...routing.use, alternateLinks({ origin })]`).
   */
  use?: readonly RoutingPlugin[];
  /**
   * The trailing slash of every URL Comvi generates (links, `getPathname`, alternates, the
   * middleware's `Location`): `true` ends it with `/` (`/de/about/`, the root `/de/`; never
   * after a last segment with a dot, `/files/a.pdf`), `false` with none. Unset: as written.
   * It never redirects a request for its slash alone. It must equal `trailingSlash` in
   * next.config, which redirects first; a difference throws in development and in
   * `next build` (`slash_mismatch`).
   * @default undefined
   */
  trailingSlash?: boolean;
}

/**
 * The routing `defineRouting` returns, with its defaults applied, and what every public
 * function takes (`createGetPathname`, `getAlternates`, `<I18nProvider routing>`). Plain
 * data with the same keys as the options, so `createMiddleware({ ...routing, ... })` works.
 *
 * Only the fields every routing has are required; an option a later release adds is
 * optional here, so a `Routing` built by hand keeps compiling.
 *
 * @typeParam T - The locales, a union (`"en" | "de"`).
 * @typeParam P - The `pathnames` map, with its literal keys.
 */
export interface Routing<T extends string = string, P extends Pathnames<T> = Pathnames<T>> {
  locales: readonly T[];
  defaultLocale: T;
  localePrefix: LocalePrefixMode;
  localeCookie: LocaleCookieConfig;
  pathnames: P;
  /** As written in `defineRouting`; unset: the slash as written. */
  trailingSlash?: boolean;
  /** As written in `defineRouting`; absent under `localePrefix: "never"` (inert there) or when empty. */
  localePrefixes?: Readonly<Record<string, string>>;
  /** As written in `defineRouting`. */
  domains?: readonly DomainConfig<T>[];
  /** As written in `defineRouting` (always a list there, `[]` without plugins). */
  use?: readonly RoutingPlugin[];
}

/**
 * Typed hrefs, opt-in: augment this interface with your routing and
 * a template href's `pathname` autocompletes the keys of `pathnames`, its `params` follow
 * the key. Any other string is still accepted (non-strict).
 *
 * @example
 * ```ts
 * declare module "@comvi/next" {
 *   interface Register {
 *     routing: typeof routing;
 *   }
 * }
 * ```
 */
export interface Register {}

/** The keys of the registered `pathnames`; `never` without a {@link Register}. */
type RegisteredKey = Register extends { routing: { pathnames: infer P } }
  ? keyof P & string
  : never;

/** The locales of the registered routing; `string` without a {@link Register}. */
export type RegisteredLocale = Register extends { routing: { locales: readonly (infer L)[] } }
  ? L & string
  : string;

/** A `pathname` of a template href: the registered keys, or any string. */
export type HrefPathname = RegisteredKey | (string & {});

/** Parameter values as the app writes them: decoded text; a list for a catch-all. */
export type ParamValues = Readonly<Record<string, string | readonly string[] | undefined>>;

type Segments<S extends string> = S extends `${infer A}/${infer B}` ? A | Segments<B> : S;

/**
 * The `params` a key's brackets ask for: `[name]` a string, `[...name]` a non-empty list,
 * `[[...name]]` an optional list.
 */
export type ParamsOf<K extends string> = {
  [
    S in Segments<K> as S extends `[[${string}`
      ? never
      : S extends `[...${infer N}]`
        ? N
        : S extends `[${infer N}]`
          ? N
          : never
  ]: S extends `[...${string}` ? readonly string[] : string;
} & {
  [S in Segments<K> as S extends `[[...${infer N}]]` ? N : never]?: readonly string[];
};

/**
 * An object href: a `pathname` with brackets names a page by its
 * key and `params` fill it (`{ pathname: "/blog/[slug]", params: { slug: "hello" } }`);
 * a concrete `pathname` is a path, as in a string href. `query` and `hash` are kept.
 */
export type HrefObject<K extends string = string> = Omit<UrlObject, "pathname"> & {
  pathname: K;
} & ParamsField<K>;

/**
 * `params` of an object href: typed by the key, and required when the key has a required
 * parameter, only for a key of the routing in {@link Register}; otherwise any values, optional.
 */
type ParamsField<K extends string> = K extends RegisteredKey
  ? K extends `${string}[${string}`
    ? {} extends ParamsOf<K>
      ? { params?: ParamsOf<K> }
      : { params: ParamsOf<K> }
    : { params?: ParamValues }
  : { params?: ParamValues };

/** What a navigation function takes: a concrete path or an {@link HrefObject}. */
export type Href<K extends string = string> = string | HrefObject<K>;

/**
 * Translated parameter values per locale: `{ de: { slug: "hallo" } }`.
 * A parameter a locale does not name keeps the current value.
 */
export type LocaleParamsValue<L extends string = RegisteredLocale> = Readonly<
  Partial<Record<L, ParamValues>>
>;
