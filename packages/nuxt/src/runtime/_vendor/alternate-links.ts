// GENERATED from packages/locale-routing/src/alternate-links.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { collectAlternates, oneLocalePerUrl, pathAlternates, type Alternates } from "./alternates";
import { outsideI18n } from "./pathnames";
import { BUILTIN } from "./brand";
import { routingError } from "./validate";

/** Defined by `@comvi/next`'s two builds; absent elsewhere. */
declare const __DEV__: boolean | undefined;
import { hasPrefixes, plainPageUrl } from "./url";
import type { RoutingPlugin } from "./plugins";

// ---------------------------------------------------------------------------
// The `Link` header (routing contract 5.9, design note D.4, E6, E12): the alternates of the
// page a continued response renders, as absolute URLs. Its own module: an app that does not
// use it never imports it (Next: `createMiddleware({ ...routing, use: [...(routing.use ?? []),
// alternateLinks({ origin })] })`; Nuxt: the module key). Middleware-only.
// ---------------------------------------------------------------------------

/** A character a URI reference may hold as written (RFC 3986); every other is percent-encoded. */
const URI = /[^\w\-.~:/?#[\]@!$&'()*+,;=%]/g;
const encodeChar = (c: string) => {
  try {
    return encodeURIComponent(c);
  } catch {
    return "%EF%BF%BD"; // a lone surrogate: U+FFFD, as a URL parser writes it
  }
};

/**
 * The `Link` header VALUE of alternates (Google's "localized versions" form, as next-intl's
 * `getAlternateLinksHeaderValue` writes it): one `<url>; rel="alternate"; hreflang="…"` per
 * entry of `languages`, `x-default` included, joined by `, `. A relative URL is made absolute
 * on `origin` (the request's origin and base path, for an app without domains; with domains
 * every URL is absolute already). A character a URI reference cannot hold is percent-encoded,
 * so no `>` or quote ends the entry early. `undefined` without `languages` (under `never`
 * without domains one URL serves every locale: no header, as next-intl).
 */
export function linkHeaderValue(alternates: Alternates, origin: string): string | undefined {
  const languages = alternates.languages;
  if (!languages) return undefined;
  const links: string[] = [];
  for (const [hreflang, url] of Object.entries(languages)) {
    const absolute = /^[a-z][a-z\d+.-]*:/i.test(url) ? url : origin + url;
    links.push(
      "<" +
        absolute.replace(URI, encodeChar) +
        '>; rel="alternate"; hreflang="' +
        hreflang.replace(/[^\w-]/g, "") +
        '"',
    );
  }
  return links.length ? links.join(", ") : undefined;
}

/** The `alternateLinks` options (review S5). */
export interface AlternateLinksOptions {
  /**
   * The app's origin (`https://example.com`, a port where it is not the scheme's) for an app
   * WITHOUT `domains`: the header's absolute URLs are built on it, never on a request header
   * (a reflected `Host` or `X-Forwarded-Host` behind a shared cache would let a client poison
   * the hreflang others receive). With `domains` the configured hosts are used and `origin` is
   * an error. The request's base path is added after it.
   */
  readonly origin?: string;
}

const ORIGIN =
  /^https?:\/\/[a-z0-9.-]+(?::(\d{1,5}))?$|^https?:\/\/\[[0-9a-f:]+\](?::(\d{1,5}))?$/i;

/**
 * The `alternateLinks` behaviour: on every CONTINUED response (the adapter's one rule,
 * `RoutingPlugins.continued`) the `Link` header of the page in its locale, or of the path off
 * the map; absolute URLs on each locale's home with the `domains` plugin, else on the
 * configured `origin`; none without either (an unchecked production config never reflects a
 * request header). Translated parameter values are not known to the middleware: such a page
 * lists the untranslated ones (a page that needs them sets its alternates through
 * `getAlternates` / `useLocaleHead`).
 */
export function alternateLinks(options: AlternateLinksOptions = {}): RoutingPlugin {
  const origin = options.origin;
  return {
    name: "alternateLinks",
    [BUILTIN]: true,
    // development and build only (Next's production build drops it with `__DEV__`)
    check:
      typeof __DEV__ === "undefined" || __DEV__
        ? (routing, pkg) => {
            const withDomains = !!(routing.domains && routing.domains.length);
            const m = origin === undefined ? undefined : ORIGIN.exec(origin);
            const port = m && Number(m[1] || m[2] || 1);
            const ok = withDomains
              ? origin === undefined
              : !!m && port! >= 1 && port! <= 65535 && !/:(80|443)$/.test(origin!);
            if (!ok)
              throw routingError(
                pkg,
                "link_origin",
                "`alternateLinks({ origin })`" +
                  (origin === undefined ? "" : " (" + JSON.stringify(origin) + ")"),
              );
          }
        : undefined,
    setup(routing, compiled) {
      return {
        continued(request, scope, info) {
          const destOf = scope.destOf;
          // one URL for every locale (`never` without domains), or nowhere to put a relative
          // URL (no domains, no origin): no header
          if ((!hasPrefixes(routing.localePrefix) && !destOf) || (!destOf && !origin))
            return undefined;
          const alternates =
            info.ref && compiled
              ? outsideI18n(compiled, info.ref.key)
                ? {}
                : // `alternatesOf` without values (no encoder on the Edge): the same URLs
                  oneLocalePerUrl(
                    collectAlternates(
                      routing.locales,
                      routing.defaultLocale,
                      info.locale,
                      true,
                      (l) =>
                        plainPageUrl(compiled, routing, info.ref!, l, {
                          op: 2,
                          dest: destOf && destOf(l, 2),
                        }) || undefined,
                    ),
                    destOf,
                  )
              : pathAlternates(routing, info.path, info.locale, true, destOf);
          const value = linkHeaderValue(alternates, (origin || "") + (request.basePath || ""));
          return value ? { Link: value } : undefined;
        },
      };
    },
  };
}
