/**
 * @comvi/core/plugins — the locale detector and persistence that `@comvi/plugin-locale-
 * detector` provided, over the one `negotiate()` (locale.ts).
 *
 * ```ts
 * import { createI18n } from "@comvi/core";
 * import { detect, persist } from "@comvi/core/plugins";
 *
 * const i18n = createI18n({
 *   locale: "en",
 *   plugins: [detect({ locales: ["en", "de", "pt-BR"] }), persist()],
 * });
 * ```
 *
 * `detect()` is a plugin: in `setup` — before the instance starts its first
 * loads — it switches to the first source in `order` that names one of its `locales`:
 * `query` (`?lang=`), `cookie` (`comvi_locale`), `storage` (localStorage `comvi_locale`),
 * `navigator` (`navigator.languages`). The answer is the `locales` entry AS SPELLED. So
 * nothing is loaded for the `locale` option when a source names another locale; `locale`
 * is the answer when none does (or the detected locale fails to load at all).
 * `persist()` writes every locale switch back (cookie by default, or localStorage).
 * Outside a browser both read and write nothing.
 */
import { CORE, VER, type Plugin } from "./instance";
import { negotiate } from "./locale";

declare const __DEV__: boolean;

/** The cookie and storage key `detect()` reads and `persist()` writes. */
export const LOCALE_KEY = "comvi_locale";

export type DetectSource = "query" | "cookie" | "storage" | "navigator";

export interface DetectOptions {
  /** The locales the app has, as it spells them. */
  locales: readonly string[];
  /** Sources, most trusted first. Default `["query", "cookie", "storage", "navigator"]`. */
  order?: readonly DetectSource[];
  /** The query parameter. Default `"lang"`. */
  queryParam?: string;
  /** The cookie and localStorage key. Default `"comvi_locale"`. */
  key?: string;
}

const readCookie = (name: string): string | undefined => {
  for (const c of document.cookie.split(";")) {
    const i = c.indexOf("=");
    if (c.slice(0, i).trim() == name) return decodeURIComponent(c.slice(i + 1).trim());
  }
};

/**
 * Reads one source; a source that throws (blocked storage, sandboxed cookies) reads nothing.
 * Strict comparisons: a source that is no string (`["storage"]`, JS only) reads nothing too.
 */
const read = (source: DetectSource, query: string, key: string): readonly string[] => {
  try {
    const v =
      source === "query"
        ? new URLSearchParams(location.search).get(query)
        : source === "cookie"
          ? readCookie(key)
          : source === "storage"
            ? localStorage.getItem(key)
            : // An unknown source (JS only) reads nothing.
              source === "navigator" &&
              (navigator.languages && navigator.languages.length
                ? navigator.languages
                : navigator.language);
    return v ? ([] as string[]).concat(v) : [];
  } catch {
    return [];
  }
};

/**
 * The plugin that starts the instance in the first supported locale a source names. A
 * detected locale that fails to load entirely leaves the instance on its `locale` option,
 * loaded as the core's own failed switch leaves it; a detected switch that a newer
 * `setLocale()` overtakes changes nothing, and nothing is requested again afterwards.
 */
export const detect = (o: DetectOptions): Plugin => {
  // Names that are not in the type throw in development: the 0.7 names (`supportedLocales`,
  // `lookupQuerystring`) as renames, two near misses (`supported`, `query`) as unknown options.
  if (__DEV__)
    for (const [old, renamed, was] of [
      ["supportedLocales", "locales", 1],
      ["lookupQuerystring", "queryParam", 1],
      ["supported", "locales"],
      ["query", "queryParam"],
    ] as const)
      // A key from a spread with nothing under it is no error.
      if ((o as unknown as Record<string, unknown> | undefined)?.[old] !== undefined)
        throw new TypeError(
          was
            ? `[@comvi/core/plugins] detect(): \`${old}\` is now \`${renamed}\``
            : `[@comvi/core/plugins] detect() has no option \`${old}\`: did you mean \`${renamed}\`?`,
        );
  // In both builds: without the list, every source would fail to negotiate.
  if (!Array.isArray(o?.locales))
    throw new TypeError(
      "[@comvi/core/plugins] detect(): `locales` is required, an array of locales",
    );
  const {
    locales,
    order = ["query", "cookie", "storage", "navigator"],
    queryParam = "lang",
    key = LOCALE_KEY,
  } = o;
  // Development only: an `order` entry outside the four (JS only) would read nothing.
  if (__DEV__)
    for (const s of order)
      if (!["query", "cookie", "storage", "navigator"].includes(s))
        throw new TypeError(
          `[@comvi/core/plugins] detect(): \`order\` has no source \`${s}\`; the sources are query, cookie, storage, navigator`,
        );
  return {
    name: "detect",
    // The built-in detector's identity (`@comvi/next` leaves it out, whatever its `name`).
    [VER]: 1,
    setup(i18n) {
      if (typeof document != "undefined")
        for (const s of order) {
          const hit = negotiate(read(s, queryParam, key), locales);
          if (hit) {
            if (hit != i18n.locale) void i18n.setLocale(hit);
            return;
          }
        }
    },
  };
};

export interface PersistOptions {
  /** Where the locale goes. Default `"cookie"`. */
  to?: "cookie" | "storage";
  /** The cookie or localStorage key. Default `"comvi_locale"`. */
  key?: string;
  /** Cookie lifetime in seconds. Default one year. */
  maxAge?: number;
  /** Cookie path. Default `"/"`. */
  path?: string;
  /** Cookie domain. */
  domain?: string;
}

/** A plugin that writes every locale switch to a cookie (or localStorage). */
export const persist = ({
  to = "cookie",
  key = LOCALE_KEY,
  maxAge = 31536000,
  path = "/",
  domain,
}: PersistOptions = {}): Plugin => ({
  name: "persist",
  setup(i18n) {
    // From the `locale` option, not the locale now: a switch `detect()` made in its own setup,
    // before this one, is written too; an instance that never switches writes nothing.
    let last = CORE.get(i18n)!.o.locale;
    const w = () => {
      if (i18n.locale == last || typeof document == "undefined") return;
      last = i18n.locale;
      try {
        if (to == "storage") localStorage.setItem(key, last);
        else
          document.cookie =
            `${key}=${encodeURIComponent(last)}; path=${path}; max-age=${maxAge}; SameSite=Lax` +
            (domain ? `; domain=${domain}` : "") +
            (location.protocol == "https:" ? "; Secure" : "");
      } catch {
        /* blocked storage: nothing to persist into */
      }
    };
    w();
    return i18n.on(w);
  },
});
