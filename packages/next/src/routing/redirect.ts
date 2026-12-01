// Bare, as Next documents it: in a Route Handler and a metadata route Next resolves it to its
// server-layer module; `next/navigation.js` would bypass that and fail `next build` there
// (Turbopack). This module is in the `react-server` build only, which plain Node never loads.
import { redirect as nextRedirect } from "next/navigation";
import { requireUrl, routingError } from "@comvi/locale-routing";
import type { Href, HrefPathname, Routing } from "./types";
import { getSwitchRouting } from "./localeSwitch";
import { urlOf } from "./utils";

/**
 * The second argument of Next's `redirect`: `"push"` or `"replace"` as strings on every
 * supported Next, plus the installed Next's own type (an `enum RedirectType` in Next 15, whose
 * members a plain string does not satisfy; a string union in Next 16).
 */
export type RedirectType = "push" | "replace" | NonNullable<Parameters<typeof nextRedirect>[1]>;

/** What `redirect` of {@link createRedirect} takes. */
export interface RedirectOptions<T extends string = string, K extends string = string> {
  /** A path without a locale prefix, Next's URL object, or a template with `params` (5.5). */
  href: Href<K>;
  /** Required: on the server there is no current locale to fall back to. */
  locale: T;
  /**
   * The named switch's URL: the locale's prefix where the mode has prefixes, the default
   * locale's too (`/en/about`). The middleware records the locale in the cookie and redirects to
   * the public URL. Use it to change the visitor's language.
   */
  forcePrefix?: boolean;
}

/**
 * Server redirects to localized URLs (routing contract 5.1), for Server Components, Server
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
export function createRedirect<T extends string>(routing: Routing<T>) {
  return {
    redirect<K extends HrefPathname = string>(
      { href, locale, forcePrefix }: RedirectOptions<T, K>,
      type?: RedirectType,
    ): never {
      if (!routing.locales.includes(locale))
        throw routingError(
          "@comvi/next",
          "unknown_locale",
          "`redirect` locale (" + JSON.stringify(locale) + ")",
        );
      // `""` and `{ pathname: "" }` are "no URL" in `urlOf` (S5): `no_url` below.
      const url = forcePrefix
        ? urlOf(getSwitchRouting(routing), href, locale, 1)
        : urlOf(routing, href, locale);
      const written = typeof href === "string" ? href : String(href.pathname);
      return nextRedirect(
        requireUrl(
          "@comvi/next",
          url,
          "`redirect` href " + JSON.stringify(written) + " in " + JSON.stringify(locale),
        ),
        type as Parameters<typeof nextRedirect>[1],
      );
    },
  };
}
