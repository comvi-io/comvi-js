// GENERATED from packages/locale-routing/src/validate.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { encodePath } from "./pathnames";

// ---------------------------------------------------------------------------
// Configuration errors: ONE table of codes, the same texts in both frameworks.
// `tests/config-errors.test.ts` walks this table and fails for a code that no
// fixture throws, so a new error cannot land without its test.
// ---------------------------------------------------------------------------

export const ROUTING_ERRORS = {
  unknown_key: "is not an option",
  invalid_value: "must be one of",
  later: "is not available yet: it arrives in a later 0.8 release",
  not_absolute: 'must start with "/"',
  trailing_slash: 'must not end with "/"',
  root: 'cannot be "/": the root path is not translated',
  query_or_hash: 'must not contain "?" or "#"',
  encoded: 'must be readable text, not percent-encoded: it contains "%"',
  empty_segment: 'must not contain "//"',
  reserved_char: 'must not contain "(", ")", ":" or "*"',
  page_not_object: "must be an object of locales",
  locale_value: "must be a non-empty string",
  unknown_locale: "names a locale that is not in `locales`",
  locale_segment: "must not start with a locale code",
  duplicate: "is the same path as another page in this locale",
  value_is_key: "is the key of another page",
} as const;

export type RoutingErrorCode = keyof typeof ROUTING_ERRORS;

/** Defined by `@comvi/next`'s two builds; absent elsewhere. */
declare const __DEV__: boolean | undefined;

/**
 * An `Error` with the table's `code`, opening with the adapter's package name (the
 * repo's message-prefix rule): `where` names the option, `detail` ends the sentence.
 */
export function routingError(
  pkg: string,
  code: RoutingErrorCode,
  where: string,
  detail = "",
): Error {
  // The full sentence where `__DEV__` is unset (Nuxt's module, tests) or true (Next's
  // development build); the code alone in Next's production build (routing contract 5.12),
  // where this table would otherwise ship to the Edge.
  const text = typeof __DEV__ === "undefined" || __DEV__ ? ROUTING_ERRORS[code] : "(" + code + ")";
  const error = new Error("[" + pkg + "] " + where + " " + text + detail + ".") as Error & {
    code: RoutingErrorCode;
  };
  error.code = code;
  return error;
}

/**
 * Check a `pathnames` map against the grammar of routing contract 2.2 and throw
 * the first violation, naming the key and the locale. Brackets and `false` are
 * accepted by the contract but arrive in a later 0.8 release: until then they
 * throw `later`, never read as literal text.
 */
export function validatePathnames(
  pathnames: unknown,
  locales: readonly string[],
  pkg: string,
): void {
  if (pathnames === undefined) return;
  if (typeof pathnames !== "object" || pathnames === null || Array.isArray(pathnames)) {
    throw routingError(pkg, "page_not_object", "`pathnames`");
  }
  const map = pathnames as Record<string, unknown>;
  const checkPath = (path: string, where: string) => {
    if (!path.startsWith("/")) throw routingError(pkg, "not_absolute", where);
    if (path === "/") throw routingError(pkg, "root", where);
    if (path.endsWith("/")) throw routingError(pkg, "trailing_slash", where);
    if (/[?#]/.test(path)) throw routingError(pkg, "query_or_hash", where);
    if (path.includes("%")) throw routingError(pkg, "encoded", where);
    if (path.includes("//")) throw routingError(pkg, "empty_segment", where);
    if (/[[\]]/.test(path)) {
      throw routingError(pkg, "later", where, ": `[param]` segments in `pathnames`");
    }
    if (/[():*]/.test(path)) throw routingError(pkg, "reserved_char", where);
    const first = path.split("/")[1]!;
    if (locales.includes(first)) throw routingError(pkg, "locale_segment", where, ` ("${first}")`);
  };
  // The path each page has in each locale: its value, else its key.
  const seen = new Map<string, string>();
  for (const key in map) {
    const where = `\`pathnames["${key}"]\``;
    checkPath(key, where);
    const byLocale = map[key];
    if (byLocale === false)
      throw routingError(pkg, "later", where, ": `false` (a page outside i18n)");
    if (typeof byLocale !== "object" || byLocale === null || Array.isArray(byLocale)) {
      throw routingError(pkg, "page_not_object", where);
    }
    for (const locale in byLocale as Record<string, unknown>) {
      const at = `\`pathnames["${key}"]["${locale}"]\``;
      if (!locales.includes(locale)) throw routingError(pkg, "unknown_locale", at);
      const value = (byLocale as Record<string, unknown>)[locale];
      if (value === false)
        throw routingError(pkg, "later", at, ": `false` (a locale switched off)");
      if (typeof value !== "string" || value === "") throw routingError(pkg, "locale_value", at);
      checkPath(value, at);
    }
  }
  const keys = new Set(Object.keys(map).map(encodePath));
  for (const key in map) {
    for (const [locale, value] of Object.entries(map[key] as Record<string, string>)) {
      if (encodePath(value) !== encodePath(key) && keys.has(encodePath(value))) {
        throw routingError(
          pkg,
          "value_is_key",
          `\`pathnames["${key}"]["${locale}"]\` ("${value}")`,
        );
      }
    }
  }
  for (const locale of locales) {
    for (const key in map) {
      const value = (map[key] as Record<string, string | undefined>)[locale] ?? key;
      const path = encodePath(value);
      const other = seen.get(`${locale}\n${path}`);
      if (other !== undefined) {
        throw routingError(
          pkg,
          "duplicate",
          `\`pathnames["${key}"]\` in "${locale}" ("${value}")`,
          ` (\`pathnames["${other}"]\`)`,
        );
      }
      seen.set(`${locale}\n${path}`, key);
    }
  }
}
