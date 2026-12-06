import { routingError, unprefixedLocales } from "@comvi/locale-routing";
import type { LocaleParamsValue, Routing } from "./types";
import type { DestOf } from "./context";
import { formatUrl, localizedRef, pageUrl, resolvePath, tableOf, type Table } from "./core";
import { localizeHref, pathWithoutLocale } from "./utils";

declare const __DEV__: boolean;

/** A page identity (the core's), named here so a declaration names no private package. */
type Identity = {
  readonly key: string;
  readonly captures: Readonly<Record<string, string | readonly string[]>>;
};

const own = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);

/**
 * The locales whose translated values are unusable for the page `ref` (`undefined`: a
 * path the map does not know, which has no parameters): a missing, empty, `.`/`..`, wrongly
 * shaped value or a name the page's key does not have (`param_missing`, `param_value`,
 * `param_kind`, `param_unknown`). Unless `quiet`, a development build throws the first one
 * (the author sees it where the data is given); in production such a locale has no URL.
 */
export function unusableLocales(
  compiled: object | undefined,
  ref: Identity | undefined,
  path: string,
  values: LocaleParamsValue<string> | undefined,
  quiet: boolean,
): Set<string> {
  const bad = new Set<string>();
  for (const l in values || {}) {
    const given = own(values!, l) && values![l];
    if (!given) continue;
    try {
      if (compiled && ref) localizedRef(compiled as Table, ref, values, l);
      else {
        const name = Object.keys(given).find((n) => given[n] !== undefined);
        if (name !== undefined)
          throw routingError(
            "@comvi/next",
            "param_unknown",
            '`pathname` "' + path + '"',
            __DEV__ ? ' ("' + name + '"; its parameters: none)' : "",
          );
      }
    } catch (error) {
      if (__DEV__ && !quiet) throw error;
      bad.add(l);
    }
  }
  return bad;
}

/**
 * The page the browser's `pathname` is in `locale`, as `useSwitchLocalePath` and
 * `<LocaleParams>` read it.
 */
export function currentPage(
  routing: Routing,
  pathname: string,
  locale: string,
  unprefixed?: readonly string[],
): { rest: string; compiled: object | undefined; ref: Identity | undefined } {
  const rest = pathWithoutLocale(routing, pathname, locale);
  const compiled = tableOf(routing.pathnames);
  const found =
    compiled &&
    resolvePath(
      compiled,
      rest,
      locale,
      unprefixed || unprefixedLocales(routing.localePrefix, routing.locales),
    );
  return { rest, compiled, ref: found ? { key: found.key, captures: found.captures } : undefined };
}

/**
 * The URL of the page on `pathname` (the browser's, with its prefix) in `target`, for a
 * locale switch (`useSwitchLocalePath`, the routing rules): the page the URL is in the
 * current locale, with the translated `values` merged by name; another locale is a named
 * switch (prefixed), the current one its public URL; `""` where the page has none, or for a
 * locale outside `locales`.
 */
export function switchLocalePath(
  routing: Routing | null,
  pathname: string,
  current: string,
  target: string,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
  unprefixed?: readonly string[],
): string {
  // A locale outside `locales` has no URL (an inert link), as in Nuxt.
  if (routing && !routing.locales.includes(target)) return "";
  const op = target === current ? 0 : 1;
  const dest = destOf && destOf(target, op);
  if (!routing) {
    const rest =
      pathname === `/${current}`
        ? "/"
        : pathname.startsWith(`/${current}/`)
          ? pathname.slice(current.length + 1)
          : pathname;
    return localizeHref(rest, target);
  }
  const page = currentPage(routing, pathname, current, unprefixed);
  const { rest, ref } = page;
  const compiled = page.compiled as Table | undefined;
  // Unusable translated values: no URL in that locale, never a throw here
  // (`<LocaleParams>` reports them in development where they are given).
  if (unusableLocales(compiled, ref, rest, values, true).has(target)) return "";
  return ref
    ? pageUrl(compiled!, routing, ref, target, {
        op,
        values,
        slash: rest.length > 1 && rest.endsWith("/"),
        dest,
      })
    : formatUrl(compiled, routing, rest, target, { op, dest });
}
