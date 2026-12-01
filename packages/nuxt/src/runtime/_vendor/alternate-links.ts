// GENERATED from packages/locale-routing/src/alternate-links.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { collectAlternates, pathAlternates, type Alternates } from "./alternates";
import { outsideI18n } from "./pathnames";
import { requestHost } from "./host";
import { hasPrefixes, plainPageUrl } from "./url";
import type { RoutingPlugin } from "./plugins";

// ---------------------------------------------------------------------------
// The `Link` header (routing contract 5.9, design note D.4, E6, E12): the alternates of the
// page a continued response renders, as absolute URLs. Its own module: an app that does not
// use it never imports it (Next: `use: [alternateLinks]`; Nuxt: `alternateLinks: true`).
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

/**
 * The `alternateLinks` behaviour: on every CONTINUED response (the adapter's one rule,
 * `RoutingPlugins.continued`) the `Link` header of the page in its locale, or of the path off
 * the map; absolute URLs on each locale's home with the `domains` plugin, else on the request's
 * origin (`Host`; `X-Forwarded-Host` only with `trustForwardedHost`). Translated parameter
 * values are not known to the middleware: such a page lists the untranslated ones (a page that
 * needs them sets its alternates through `getAlternates` / `useLocaleHead`).
 */
export const alternateLinks: RoutingPlugin = {
  name: "alternateLinks",
  setup(routing, compiled) {
    return {
      continued(request, scope, info) {
        const destOf = scope.destOf;
        // one URL for every locale (`never` without domains): no header
        if (!hasPrefixes(routing.localePrefix) && !destOf) return undefined;
        const alternates =
          info.ref && compiled
            ? outsideI18n(compiled, info.ref.key)
              ? {}
              : // `alternatesOf` without values (no encoder on the Edge): the same URLs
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
                )
            : pathAlternates(routing, info.path, info.locale, true, destOf);
        const host = requestHost(
          request.header("host"),
          request.header("x-forwarded-host"),
          routing.trustForwardedHost,
        );
        // without domains the URLs are relative: no Host, no absolute URL, no header
        if (!host && !destOf) return undefined;
        const protocol = request.protocol.endsWith(":") ? request.protocol : request.protocol + ":";
        const value = linkHeaderValue(
          alternates,
          protocol + "//" + host + (request.basePath || ""),
        );
        return value ? { Link: value } : undefined;
      },
    };
  },
};
