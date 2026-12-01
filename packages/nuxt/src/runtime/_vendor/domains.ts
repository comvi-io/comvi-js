// GENERATED from packages/locale-routing/src/domains.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import {
  finishUrl,
  hasPrefixes,
  prefixUse,
  type Dest,
  type DestOf,
  type LocalePrefixMode,
  type RoutingShape,
} from "./url";
import type { RequestInfo, RequestScope, RoutingPlugin } from "./plugins";
import { requestHost } from "./host";
import { builtin } from "./brand";

// ---------------------------------------------------------------------------
// Domains (routing contract 5.4, design note A.2 `Dest`, B.7): data in `routing.domains`,
// behaviour in this module, which an app without domains never imports (zero bytes for the
// unused: Next attaches it through `use: [domains]`, Nuxt's build template by the module key).
// Pure functions: the host is passed in, the adapters read the request.
// ---------------------------------------------------------------------------

/** One entry of `routing.domains` (routing contract 2.1, 5.4). */
export interface DomainConfig {
  /**
   * The host this domain answers on, with a port where it is not the protocol's own:
   * `example.de`, `localhost:3001`. No scheme, no path. Compared exactly, port included,
   * without case.
   */
  readonly domain: string;
  /** The locale without a prefix on this domain; one of its `locales`. */
  readonly defaultLocale: string;
  /** The locales this domain serves (the default among them); each one of the top `locales`. */
  readonly locales: readonly string[];
}

/** The configured domain a host is (exact, port included, without case); `undefined`: an unknown host. */
export function domainOf(
  domains: readonly DomainConfig[],
  host: string | undefined,
): DomainConfig | undefined {
  const h = host && host.toLowerCase();
  return h ? domains.find((d) => d.domain.toLowerCase() === h) : undefined;
}

/** A locale's home: the domain where it is the default, else the first that lists it. */
export function homeOf(domains: readonly DomainConfig[], locale: string): DomainConfig | undefined {
  return (
    domains.find((d) => d.defaultLocale === locale) ||
    domains.find((d) => d.locales.includes(locale))
  );
}

/**
 * The origin of a domain's absolute URLs: the protocol (`"https:"`; in development the
 * request's, the adapter passes it), `//`, the CONFIGURED host (never request text: a
 * cross-host authority comes only from the validated list, D.5 invariant 2), the base path.
 */
const originOf = (d: DomainConfig, protocol: string, basePath = "") =>
  (protocol.endsWith(":") ? protocol : protocol + ":") + "//" + d.domain.toLowerCase() + basePath;

/**
 * THE destination of a URL in `locale` (design note A.2, E4), chosen BEFORE the prefix, which
 * {@link finishUrl} then decides by THAT destination's default (`Dest.d`):
 * - navigate (`op` 0) and a named switch (`op` 1): this host when it serves the locale (a
 *   relative URL), else the locale's home, absolute; an unknown host: as without domains;
 * - SEO (`op` 2: canonical, hreflang, `Link`): always the locale's home, absolute.
 */
export function domainDestOf(
  domains: readonly DomainConfig[],
  defaultLocale: string,
  host: string | undefined,
  protocol: string,
  basePath?: string,
): DestOf {
  const here = domainOf(domains, host);
  return (locale, op): Dest => {
    if (op !== 2 && !here) return { d: defaultLocale };
    const home = homeOf(domains, locale);
    // this host serves it, or is its home (review N3: an unvalidated config never loops here)
    if (op !== 2 && (here!.locales.includes(locale) || home === here))
      return { d: here!.defaultLocale };
    // (a locale in no domain is a configuration error; unvalidated, it stays here)
    return home
      ? { d: home.defaultLocale, o: originOf(home, protocol, basePath) }
      : { d: defaultLocale };
  };
}

/**
 * THE `Location` of a redirect to another domain (`dest.o` set): absolute on the destination
 * and ALWAYS prefixed, whatever the mode (`never` included), because the destination has no
 * cookie for the locale and its `/` would detect again: the URL carries the locale, the
 * destination selects it by its path and writes the cookie (5.4, revision 10: "the destination
 * writes"); this response writes none. The request's own path change happens in this SAME
 * response (the page's public path in the locale). Bound: such a request reaches its page in at
 * most two responses, this one and, where the locale is the destination's default under
 * `as-needed` or any locale under `never`, the destination's prefix drop that records the choice
 * (the named switch's redirect); one under `always` and `prefix_and_default`.
 *
 * It is always 307, `redirectStatusCode` notwithstanding (review N1): the locale may come from
 * the path, but the destination's next response may drop that prefix and write the cookie, which
 * a cached permanent redirect would shortcut on a later visit; a second status rule for this one
 * case is not worth it.
 */
export function domainRedirectUrl(
  routing: RoutingShape,
  path: string,
  locale: string,
  dest: Dest,
): string {
  return finishUrl({ ...routing, localePrefix: "always" }, path, locale, { dest });
}

/**
 * The locales and the default a host serves (`selectLocale`'s `scope`, D1): detection
 * chooses among them, step 4 gives the domain's default. An unknown host: `undefined` (the
 * configured ones).
 */
export function domainScope(
  domains: readonly DomainConfig[],
  host: string | undefined,
): { defaultLocale: string; locales: readonly string[] } | undefined {
  const d = domainOf(domains, host);
  return d && { defaultLocale: d.defaultLocale, locales: d.locales };
}

/**
 * `U` of design note B.1 with domains: the locales that share the one unprefixed route table.
 * Under `never` every locale; in a mode where a default has a public unprefixed URL, the top
 * `defaultLocale` and each domain's default (each once, the top first), when that is more than
 * one locale; else `undefined`. The SAME list goes to `validatePathnames` (`opts.unprefixed`,
 * so the "addresses without a prefix" rules of 2.2 apply to the domain defaults) and to
 * `resolvePath` (`unprefixed`).
 */
export function domainsUnprefixed(
  mode: LocalePrefixMode,
  locales: readonly string[],
  defaultLocale: string,
  domains: readonly DomainConfig[],
): readonly string[] | undefined {
  if (!hasPrefixes(mode)) return locales;
  if (prefixUse(mode, true) === 1) return undefined;
  const u = [...new Set([defaultLocale, ...domains.map((d) => d.defaultLocale)])];
  return u.length > 1 ? u : undefined;
}

/**
 * The `domains` behaviour, for `use: [domains]` (Next) and the build template (Nuxt): before
 * selection, the host's scope and the destination of every URL of the request; the shared
 * unprefixed table of the domain defaults. Without `routing.domains` it does nothing.
 */
export const domains: RoutingPlugin = /* @__PURE__ */ builtin<RoutingPlugin>({
  name: "domains",
  destOf: (routing, host, protocol, basePath) =>
    routing.domains && routing.domains.length
      ? domainDestOf(routing.domains, routing.defaultLocale, host, protocol, basePath)
      : undefined,
  setup(routing) {
    const list = routing.domains || [];
    if (!list.length) return {};
    return {
      unprefixed: domainsUnprefixed(
        routing.localePrefix,
        routing.locales,
        routing.defaultLocale,
        list,
      ),
      scope(request: RequestInfo): RequestScope {
        const host = requestHost(
          request.header("host"),
          request.header("x-forwarded-host"),
          routing.trustForwardedHost,
        );
        return {
          scope: domainScope(list, host),
          destOf: domainDestOf(
            list,
            routing.defaultLocale,
            host,
            request.protocol,
            request.basePath,
          ),
        };
      },
    };
  },
});
