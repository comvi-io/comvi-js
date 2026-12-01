// What Next itself aliases `next/navigation` to in its server layers (`create-compiler-aliases`,
// Next 15 and 16): the full `next/navigation.js` brings the client router's contexts, which a
// Route Handler of Next 16 cannot load (lot D2 probe: `next build` fails on such a route).
import { redirect as nextRedirect } from "next/dist/api/navigation.react-server.js";
import { requireUrl, routingError } from "@comvi/locale-routing";
import type { Href, HrefPathname, Routing } from "./types";
import { getSwitchRouting } from "./localeSwitch";
import { urlOf } from "./utils";

/** Next's own `redirect` type argument (`"push"` or `"replace"`), as the installed Next names it. */
export type RedirectType = Parameters<typeof nextRedirect>[1];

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
      const url =
        href === ""
          ? ""
          : forcePrefix
            ? urlOf(getSwitchRouting(routing), href, locale, 1)
            : urlOf(routing, href, locale);
      const written = typeof href === "string" ? href : String(href.pathname);
      return nextRedirect(
        requireUrl(
          "@comvi/next",
          url,
          "`redirect` href " + JSON.stringify(written) + " in " + JSON.stringify(locale),
        ),
        type,
      );
    },
  };
}
