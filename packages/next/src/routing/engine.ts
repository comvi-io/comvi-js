import {
  collectAlternates,
  compilePathnames,
  oneLocalePerUrl,
  pageUrl,
  resolveHref,
  slugLocale,
  valueOwners,
  type CompiledPathnames,
  type PageRef,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { LocaleParamsValue, Routing } from "./types";
import type { DestOf } from "./context";
import { tableOf } from "./core";
import { appPath } from "./utils";
import { unusableLocales } from "./switch";

/**
 * The server's helpers on the shared engine: `getAlternates` and the slug locale. The client's
 * helpers run the routing core (`./core`), which the engine is held to by the oracle test.
 */

/**
 * The locale an unprefixed path names under `localePrefix: "never"`: the one
 * locale whose `pathnames` value it is. A path that is a page's key, or a slug
 * two locales share, names none.
 */
export const getSlugLocale = (pathname: string, routing: Routing): string | undefined => {
  const compiled = compilePathnames(routing.pathnames as PathnamesMap, false);
  return compiled && slugLocale(compiled, pathname.startsWith("/") ? pathname : "/" + pathname);
};

/**
 * The alternates of the page a string href names (a key, or a parameter-less slug of one
 * page), with translated `values`; `undefined` when the map does not have the page.
 */
export function pageAlternates(
  routing: Routing,
  href: string,
  locale: string,
  langs: boolean,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): Alternates | undefined {
  const written = appPath(routing, href);
  const compiled = written && compilePathnames(routing.pathnames as PathnamesMap, false);
  const ref = compiled && resolveHref(compiled, written.path);
  return ref && alternatesWith(routing, compiled, ref, locale, langs, values, destOf);
}

type Alternates = { canonical?: string; languages?: Record<string, string> };
/** A page identity (the core's), named here so a declaration names no private package. */
type Identity = {
  readonly key: string;
  readonly captures: Readonly<Record<string, string | readonly string[]>>;
};

/**
 * The alternates of a page identity: each locale's SEO URL (`pageUrl`, op 2) once,
 * a locale left out where the page has none or where its translated values are unusable.
 */
export function alternatesWith(
  routing: Routing,
  compiled: object,
  ref: Identity,
  locale: string,
  langs: boolean,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): Alternates {
  const c = compiled as CompiledPathnames;
  const bad = unusableLocales(tableOf(routing.pathnames), ref, ref.key, values, false);
  // Each locale's SEO URL on its home, absolute; one hreflang per URL
  return valueOwners(
    oneLocalePerUrl(
      collectAlternates(routing.locales, routing.defaultLocale, locale, langs, (l) =>
        bad.has(l)
          ? undefined
          : pageUrl(c, routing, ref as PageRef, l, {
              op: 2,
              values,
              dest: destOf && destOf(l, 2),
            }) || undefined,
      ),
      destOf,
    ),
    c,
    routing,
    ref as PageRef,
    values,
    destOf,
  );
}
