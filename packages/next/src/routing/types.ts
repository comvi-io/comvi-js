import type { LocaleCookieConfig } from "../middleware/types";

export type LocalePrefixMode = "always" | "as-needed" | "never";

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
   * A different URL path per locale, written as readable text: the key is the page's path
   * in the app, each value its path in that locale (`/über-uns`, not `/%C3%BCber-uns`).
   * Checked when the middleware is created (and by `defineRouting` in development): a key
   * or value that breaks the grammar throws, naming the key and the locale. `false` and
   * `[param]` segments arrive in a later 0.8 release and throw until then.
   * @example { '/about': { de: '/ueber-uns', uk: '/про-нас' } }
   */
  pathnames?: Record<string, Partial<Record<T, string | false>> | false>;
}
