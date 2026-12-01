import type { LocaleCookieConfig } from "../middleware/types";

export type LocalePrefixMode = "always" | "as-needed" | "never";

/**
 * A different URL path per locale, written as readable text: the key is the page's path
 * in the app, each value its path in that locale (`/über-uns`, not `/%C3%BCber-uns`).
 * A key is the page's folder path (`[slug]`, `[...path]`, `[[...path]]` included); a value
 * keeps the key's shape and renames its literal segments only (`/blog/[slug]` →
 * `/artikel/[slug]`). `false` arrives in a later 0.8 release and throws until then.
 * @example { '/about': { de: '/ueber-uns', uk: '/про-нас' }, '/blog/[slug]': { de: '/artikel/[slug]' } }
 */
export type Pathnames<T extends string = string> = Record<
  string,
  Partial<Record<T, string | false>> | false
>;

/**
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
}
