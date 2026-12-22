import { finishUrl, routingError } from "@comvi/locale-routing";
import type { LocaleParamsValue, Routing } from "./types";
import type { DestOf } from "./context";
import { localizedRef, pageAt, pageUrl } from "@comvi/next/routing-core";
import type { Table } from "./core";
import { allowed, pathWithoutLocale } from "./utils";

declare const __DEV__: boolean;

/** A page identity (the core's), named here so a declaration names no private package. */
export type Identity = {
  readonly key: string;
  readonly captures: Readonly<Record<string, string | readonly string[]>>;
};

const own = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);

/**
 * Development only: the locales whose translated values are unusable for the page `ref`
 * (`undefined`: a path the map does not know, which has no parameters): a missing, empty,
 * `.`/`..`, wrongly shaped value or a name the page's key does not have (`param_missing`,
 * `param_value`, `param_kind`, `param_unknown`). Unless `quiet`, the first one throws (the
 * author sees it where the data is given). Production checks nothing (an empty set).
 */
export function unusableLocales(
  compiled: object | undefined,
  ref: Identity | undefined,
  path: string,
  values: LocaleParamsValue<string> | undefined,
  quiet: boolean,
): Set<string> {
  const bad = new Set<string>();
  if (__DEV__)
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
              ' ("' + name + '"; its parameters: none)',
            );
        }
      } catch (error) {
        if (!quiet) throw error;
        bad.add(l);
      }
    }
  return bad;
}

/**
 * The page the browser's `pathname` is in `locale`, as `useSwitchLocalePath`, `<LocaleParams>`
 * and the cookie rule read it.
 */
export function currentPage(
  routing: Routing,
  pathname: string,
  locale: string,
  unprefixed?: readonly string[],
): { rest: string; compiled: Table | undefined; ref: Identity | undefined } {
  const rest = pathWithoutLocale(routing, pathname, locale);
  return { rest, ...pageAt(routing, rest, locale, unprefixed) };
}

/**
 * The URL of the page on `pathname` (the browser's, with its prefix) in `target`, for a
 * locale switch (`useSwitchLocalePath`, the routing rules): the page the URL is in the
 * current locale, with the translated `values` merged by name; another locale is a named
 * switch (prefixed), the current one its public URL; `""` where the page has none, or for a
 * locale outside `locales`. Development: a locale whose values are unusable has none too
 * (production writes a best-effort URL with them).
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
  // The href rule of every producer (`allowed`): a request path read as `//host` has no URL.
  const url = switchUrl(routing, pathname, current, target, values, destOf, unprefixed);
  return allowed(url) ? url : "";
}

function switchUrl(
  routing: Routing | null,
  pathname: string,
  current: string,
  target: string,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
  unprefixed?: readonly string[],
): string {
  const op = target === current ? 0 : 1;
  const dest = destOf && destOf(target, op);
  if (!routing) {
    const rest =
      pathname === `/${current}`
        ? "/"
        : pathname.startsWith(`/${current}/`)
          ? pathname.slice(current.length + 1)
          : pathname;
    return finishUrl({ defaultLocale: "", localePrefix: "always" }, rest, target);
  }
  const { rest, compiled, ref } = currentPage(routing, pathname, current, unprefixed);
  if (unusableLocales(compiled, ref, rest, values, true).has(target)) return "";
  return ref
    ? pageUrl(compiled!, routing, ref, target, {
        op,
        values,
        slash: rest.length > 1 && rest.endsWith("/"),
        dest,
      })
    : // a path off the map (`//` is a protocol-relative URL, kept)
      rest.startsWith("//")
      ? rest
      : finishUrl(routing, rest, target, { op, dest });
}
