/**
 * Thin adapter over the shared locale-routing primitives: re-exports the shared
 * implementations the runtime composables and the global middleware call.
 *
 * The import is `../_vendor/locale-routing`, a COMMITTED copy of
 * `packages/locale-routing/src/index.ts` (`pnpm --filter @comvi/nuxt vendor`,
 * pinned by `tests/vendor-parity.test.ts`). `nuxt-module-build` transpiles
 * `runtime/` file by file and leaves bare specifiers alone, so a workspace
 * package imported here would ship as an unresolvable import; there is no
 * bundling step to inline it with.
 */
import {
  finishUrl,
  splitLocalePrefix,
  splitPathAndSuffix,
  type Dest,
  type DestOf,
  type LocalePrefixes,
  type LocalePrefixMode,
} from "../_vendor/locale-routing";

export {
  extractLocaleFromPath,
  setQueryParamInSuffix,
  splitPathAndSuffix,
  stripLocalePrefix,
} from "../_vendor/locale-routing";

/**
 * A target that is NOT an app-internal path: an absolute URL carrying a scheme
 * (`https:`, `mailto:`, `tel:`, any RFC 3986 scheme) or a protocol-relative
 * `//host/path`. The pattern is anchored at the first character, so a colon
 * inside a path segment (`/notes:2024`) stays an ordinary path.
 *
 * Same rule as `@comvi/next`'s `isExternalHref`, written here rather than
 * shared: `runtime/` ships file by file with no bundling step, so it may only
 * import from `_vendor/`, and the vendored copy is pinned byte-for-byte to the
 * workspace locale-routing package.
 */
export function isExternalTarget(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");
}

/**
 * The rule for every URL `useLocalePath()` and `<NuxtLinkLocale>` write, `@comvi/next`'s
 * `allowed()`: an absolute URL with the scheme `http:`, `https:`, `mailto:` or `tel:` (read as a
 * URL parser reads it), or an origin-less URL that stays on this site as a browser resolves it
 * (`//host`, `\\host` and `/\\host` leave it). Anything else (`javascript:`, `data:`, another
 * scheme) has no URL.
 */
export function allowedUrl(url: string): boolean {
  try {
    return /^(https?|mailto|tel):$/.test(new URL(url).protocol);
  } catch {
    // origin-less: the same origin against an `http:` and an `https:` page
    for (const origin of ["https://app.invalid", "http://app.invalid"])
      try {
        if (new URL(url, origin + "/").origin !== origin) return false;
      } catch {
        return false;
      }
    return true;
  }
}

/**
 * `?tab=billing` / `#details`: a target with no path at all. It resolves
 * against the CURRENT document URL, which is already localized — prefixing it
 * would send the link to the locale root and drop the page the user is on.
 */
export function isQueryOrFragmentOnly(target: string): boolean {
  return target.startsWith("?") || target.startsWith("#");
}

/**
 * The routing and the core's options of a URL in `locale`: a NAMED switch (`sw`) is the core's
 * operation 1, which names the locale by its prefix wherever the
 * mode has prefixes (`/en/about` under `as-needed` and `prefix-and-default`); under `never` the
 * switch still names it (`/de/about`), the transit URL the route middleware answers with the
 * cookie and the unprefixed path. The route middleware answers a switch to the public path, or
 * (`prefix-and-default`'s default) where it stands, and records the cookie: that is how a
 * switch wins over a cookie that names another locale, also in a new tab.
 */
export function urlIn<R extends { localePrefix: LocalePrefixMode; destOf?: DestOf }>(
  routing: R,
  sw: boolean,
  locale: string,
): { routing: R; o: { op: 0 | 1; dest?: Dest } } {
  const op = sw ? 1 : 0;
  return {
    // The mode as configured: the core's operation 1 adds the transit prefix itself and judges
    // the PUBLIC URL (under `never`, unprefixed) by the locale-code rule.
    routing,
    // the destination first (this host, else the locale's home, absolute), then the prefix
    // by that destination's default.
    o: { op, dest: routing.destOf && routing.destOf(locale, op) },
  };
}

/**
 * A router path (its locale prefix, if any, is dropped first) and its suffix as the URL of a
 * named switch to `locale` ({@link urlIn}).
 */
export function switchPath(
  path: string,
  locale: string,
  routing: {
    locales: readonly string[];
    defaultLocale: string;
    localePrefix: LocalePrefixMode;
    localePrefixes?: LocalePrefixes;
    trailingSlash?: boolean;
    destOf?: DestOf;
  },
): string {
  const { pathname, suffix } = splitPathAndSuffix(path);
  const rest = splitLocalePrefix(pathname, routing.locales, routing.localePrefixes).rest;
  const at = urlIn(routing, true, locale);
  // The core's prefix stage: the locale is one encoded segment; the slash policy
  //  makes the prefixed root `/en/` under `true`.
  return finishUrl(at.routing, rest, locale, at.o) + suffix;
}
