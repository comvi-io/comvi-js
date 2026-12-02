import type {
  Alternates,
  CompiledPathnames,
  DestOf,
  LocaleParams,
  LocalePrefixes,
  LocalePrefixMode,
  PageRef,
  Resolved,
} from "../_vendor/locale-routing";
/**
 * THE naming rule of the routes the module generates and its parse, from
 * the end. The module names its clones with it at build time; without `comvi.pathnames` the
 * runtime carries no name table and derives a clone's name with it too.
 */

/**
 * A path that renders no page of the app: Nuxt's assets and internals (`/_nuxt/…`, `/__nuxt…`)
 * and API endpoints (`/api`, `/api/…`). The route middleware leaves them alone, and the build
 * checks of `comvi.domains` let a rule on them stand.
 */
export const notPage = (path: string): boolean => /^\/(_nuxt(\/|$)|__nuxt|api(\/|$))/.test(path);

/**
 * The route of a page in a locale: the source name, with `___<locale>` on a prefixed clone, and
 * `___<locale>___default` on the unprefixed record of another locale than the first (`never`).
 */
export const routeNameOf = (
  source: string,
  locale: string,
  prefixed: boolean,
  other?: boolean,
): string =>
  prefixed ? source + "___" + locale : other ? source + "___" + locale + "___default" : source;

/**
 * The parts of a route name, read from the END: `___default`, then `___<L>` for a configured
 * locale; the rest is the source name, whatever it contains.
 */
export function parseRouteName(
  name: string,
  locales: readonly string[],
): { source: string; locale?: string; unprefixed: boolean } {
  const unprefixed = name.endsWith("___default");
  const rest = unprefixed ? name.slice(0, -10) : name;
  for (const locale of locales) {
    if (rest.endsWith("___" + locale))
      return { source: rest.slice(0, -locale.length - 3), locale, unprefixed };
  }
  return { source: name, unprefixed: false };
}

/** A route as vue-router hands it to a middleware or a component. */
export interface RouteLike {
  name?: unknown;
  path: string;
  params: Record<string, string | string[] | undefined>;
  matched?: readonly { aliasOf?: unknown }[];
}

/** The page on screen and the values it set (`useLocaleParams`). */
export interface Current {
  route: RouteLike;
  values?: LocaleParams;
}

export interface RoutingConfig {
  locales: readonly string[];
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  /** `comvi.localePrefixes`: every URL writes the prefix, never the code. */
  localePrefixes?: LocalePrefixes;
  /** `comvi.trailingSlash`: unset, the slash as written. */
  trailingSlash?: boolean;
  /** `comvi.domains`: where a URL in a locale goes; absent without domains. */
  destOf?: DestOf;
  /** With `comvi.domains`: one hreflang per URL (the core's `oneLocalePerUrl`). */
  oneUrl?: (alternates: Alternates) => Alternates;
}

/** The routing every URL helper reads, from the options baked into the build (`#build/comvi.routing`). */
export const routingOf = (c: RoutingConfig): RoutingConfig => ({
  locales: c.locales,
  defaultLocale: c.defaultLocale,
  localePrefix: c.localePrefix,
  localePrefixes: c.localePrefixes,
  trailingSlash: c.trailingSlash,
});

/**
 * What the runtime asks of `comvi.pathnames`. `#build/comvi.pathnames` is one of two
 * implementations, chosen at build time: `with-map` (the core's matcher and the name table)
 * or `no-map` (the prefix only), so an app without a map ships no matcher.
 */
export interface RoutingApi {
  /**
   * The page a request path (without its prefix) names, read in `decode`, answered in `render`:
   * the core's answer (`t` 0 a page, 1 switched off in `render`, 2 outside i18n).
   */
  pageOf(rest: string, decode: string, render: string): Resolved;
  /** The route is a page of the map (its translated values go through the core). */
  isMapped(route: RouteLike): boolean;
  /** Development: throws the core's error for values the page on screen cannot use. */
  checkParams(route: RouteLike, values: LocaleParams, config: RoutingConfig): void;
  /** Under `never`: the one locale whose record a path without a prefix is. */
  slugOf(
    path: string,
    config: Pick<RoutingConfig, "locales" | "localePrefix" | "localePrefixes">,
  ): string | undefined;
  /** The answer for a page switched off or outside i18n (with a map only). */
  offPage: typeof import("./with-map").offPage;
  /** The page has a URL in `locale` (the reselection keeps only such a locale). */
  hasUrl(page: PageRef, locale: string, config: RoutingConfig): boolean;
  /** The page has no URL in the stored cookie's locale, so landing on it keeps the cookie. */
  keepsCookie(
    rendered: string,
    stored: string | null | undefined,
    page: PageRef | undefined,
    config: RoutingConfig,
    from?: { route: RouteLike; locale: string; values?: LocaleParams },
  ): boolean;
  /** The prefix-less public path of the request in `render` (trailing slash kept). */
  publicPath(page: PageRef | undefined, rest: string, render: string): string | undefined;
  /**
   * The request `pathname` against the public URL `localized` and the page the map resolved:
   * `undefined` it is the page's URL; `true` redirect to `localized`; anything else ends the
   * navigation with that answer (a 404 rather than another page).
   */
  settle(
    route: RouteLike,
    page: PageRef | undefined,
    pathname: string,
    localized: string,
    exact: boolean,
  ): true | undefined | unknown;
  /** The route of the page a route name names, in a locale. */
  routeNameIn(name: string, locale: string, config: RoutingConfig): string;
  /**
   * The URL of a route in a locale, `""` where it has none. `sw`: a named switch (the
   * prefix named in every mode; none for a page outside i18n). `values`: translated parameter
   * values.
   */
  routeUrl(
    route: RouteLike,
    pathname: string,
    locale: string,
    config: RoutingConfig,
    sw?: boolean,
    values?: LocaleParams,
  ): string;
  /** The canonical and alternates of the route on screen (prefixed, no origin). */
  alternates(
    route: RouteLike,
    pathname: string,
    locale: string,
    config: RoutingConfig,
    langs: boolean,
    values?: LocaleParams,
  ): Alternates;
  /**
   * A named target of a page of the map (`{ name, params }`) in a locale; its params through the
   * core's encoder (its errors thrown); `undefined` off the map.
   */
  namedUrl(
    name: string,
    params: Readonly<Record<string, string | readonly string[] | undefined>>,
    locale: string,
    config: RoutingConfig,
    sw?: boolean,
    current?: Current,
  ): string | undefined;
  /** The compiled map (the `Link` header's page identity), `undefined` without one. */
  compiledMap(): CompiledPathnames | undefined;
  /**
   * An href the app wrote (prefix-less path and suffix) as a URL in a locale. `prefix`: the
   * locale whose prefix the href was written with, where its path is read first.
   */
  localizeHref(
    href: string,
    locale: string,
    config: RoutingConfig,
    sw?: boolean,
    current?: Current,
    prefix?: string,
  ): string;
}
