// Bare, as Next documents it: in a Route Handler and a metadata route Next resolves it to its
// server-layer module; `next/navigation.js` would bypass that and fail `next build` there
// (Turbopack). This module is in the `react-server` build only, which plain Node never loads.
import { redirect as nextRedirect } from "next/navigation";
import { requireUrl, routingError } from "@comvi/locale-routing";
import type { Href, HrefPathname, Routing } from "./types";
import { withTable } from "./table";
import { helperDestOf, urlOf } from "./utils";

/**
 * The second argument of Next's `redirect`: `"push"` or `"replace"` as strings on every
 * supported Next, plus the installed Next's own type (an `enum RedirectType` in Next 15, whose
 * members a plain string does not satisfy; a string union in Next 16).
 */
export type RedirectType = "push" | "replace" | NonNullable<Parameters<typeof nextRedirect>[1]>;

/** What `redirect` of {@link createRedirect} takes. */
export interface RedirectOptions<T extends string = string, K extends string = string> {
  /** A path without a locale prefix, Next's URL object, or a template with `params`. */
  href: Href<K>;
  /** Required: on the server there is no current locale to fall back to. */
  locale: T;
  /**
   * The named switch's URL: the locale's prefix where the mode has prefixes, the default
   * locale's too (`/en/about`). When the browser LOADS it as a page, the middleware records the
   * locale in the cookie and redirects to the public URL.
   *
   * Limit: Next follows a Server Action's redirect (and any redirect reached by client
   * navigation) with a client-router fetch, which the middleware does not record, so the
   * language does not change there: set the cookie in the action yourself
   * (`(await cookies()).set(...)`, the name and attributes of `localeCookie`) before calling it.
   */
  forcePrefix?: boolean;
  /**
   * With `domains`: the request's host
   * (`(await headers()).get("host")`). A locale of another domain is an absolute URL on its
   * home; unset (or another host): the locale's home, absolute.
   */
  domain?: string;
}

/**
 * Server redirects to localized URLs, for Server Components, Server
 * Actions and Route Handlers: `redirect({ href, locale, forcePrefix? }, type?)` is Next's
 * `redirect` (307; 303 in a Server Action) to the URL `<Link>` and `getPathname` give.
 * Next adds the base path. An href with no URL in that locale throws `no_url`.
 *
 * @example
 * ```ts
 * // src/i18n/navigation.ts
 * import { createRedirect } from "@comvi/next";
 * import { routing } from "./routing";
 *
 * export const { redirect } = createRedirect(routing);
 * ```
 */
export function createRedirect<T extends string>(config: Routing<T>) {
  const routing = withTable(config);
  return {
    redirect<K extends HrefPathname = string>(
      { href, locale, forcePrefix, domain }: RedirectOptions<T, K>,
      type?: RedirectType,
    ): never {
      if (!routing.locales.includes(locale))
        throw routingError(
          "@comvi/next",
          "unknown_locale",
          "`redirect` locale (" + JSON.stringify(locale) + ")",
        );
      // `""` and `{ pathname: "" }` are "no URL" in `urlOf`: `no_url` below.
      const destOf = helperDestOf(routing, domain);
      const url = urlOf(routing, href, locale, forcePrefix ? 1 : 0, destOf);
      // The href is not printed: a refused one may carry an address or a token.
      const location = requireUrl(
        "@comvi/next",
        url,
        "`redirect` href in " + JSON.stringify(locale),
      );
      // A `Location` header takes no character above U+00FF (a Route Handler answers 500): the
      // written path's non-ASCII text percent-encoded as UTF-8, as a browser sends it.
      return nextRedirect(
        location.replace(/[^\0-\x7f]/gu, (c) =>
          c.length > 1 || !/[\ud800-\udfff]/.test(c) ? encodeURI(c) : "%EF%BF%BD",
        ),
        type as Parameters<typeof nextRedirect>[1],
      );
    },
  };
}
