// GENERATED from packages/locale-routing/src/domains.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { hasPrefixes, prefixUse, type Dest, type DestOf, type LocalePrefixMode } from "./url";
import type { RequestInfo, RequestScope, RoutingPlugin } from "./plugins";
import { requestHost } from "./host";
import { builtin } from "./brand";

// ---------------------------------------------------------------------------
// Domains: data in `routing.domains`,
// behaviour in this module, which an app without domains never imports (zero bytes for the
// unused: Next attaches it through `use: [domains()]`, Nuxt's build template by the module key).
// Pure functions: the host is passed in, the adapters read the request.
// ---------------------------------------------------------------------------

/** One entry of `routing.domains`. */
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
  /**
   * This domain's own prefix mode (next-intl's per-domain `localePrefix`); unset: the routing's.
   * The custom `localePrefixes` stay the routing's (none under a top-level `never`).
   */
  readonly localePrefix?: LocalePrefixMode;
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
 * cross-host authority comes only from the validated list), the base path.
 */
const originOf = (d: DomainConfig, protocol: string, basePath = "") =>
  (protocol.endsWith(":") ? protocol : protocol + ":") + "//" + d.domain.toLowerCase() + basePath;

/** A domain's destination: its default, its own mode where it has one (`Dest.m`), an origin. */
const destAt = (d: DomainConfig, o?: string): Dest => {
  const out: { d: string; o?: string; m?: LocalePrefixMode } = { d: d.defaultLocale };
  if (o !== undefined) out.o = o;
  if (d.localePrefix) out.m = d.localePrefix;
  return out;
};

/**
 * THE destination of a URL in `locale`, chosen BEFORE the prefix, which
 * `finishUrl` then decides by THAT destination's default (`Dest.d`) and mode (`Dest.m`, the
 * domain's own `localePrefix`):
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
    // this host serves it, or is its home
    if (op !== 2 && (here!.locales.includes(locale) || home === here)) return destAt(here!);
    // (a locale in no domain is a configuration error; unvalidated, it stays here)
    return home ? destAt(home, originOf(home, protocol, basePath)) : { d: defaultLocale };
  };
}

/**
 * With domains, the locales that share the one unprefixed route table: every locale that has a
 * public unprefixed URL somewhere. Under a top-level `never` every locale (an unknown host serves
 * them all unprefixed). Else the top `defaultLocale` where the mode gives a default an unprefixed
 * URL, and per domain, in ITS mode (its own `localePrefix`, else the top one): every locale it
 * serves under `never`, its default where a default has an unprefixed URL, none under `always`;
 * each once, the top first, when that is more than one locale; else `undefined`. The SAME list
 * goes to `validatePathnames` (`opts.unprefixed`, so the "addresses without a prefix" rules of
 * `pathnames` apply to the domain defaults) and to `resolvePath` (`unprefixed`).
 */
export function domainsUnprefixed(
  mode: LocalePrefixMode,
  locales: readonly string[],
  defaultLocale: string,
  domains: readonly DomainConfig[],
): readonly string[] | undefined {
  if (!hasPrefixes(mode)) return locales;
  const u = new Set<string>();
  if (prefixUse(mode, true) !== 1) u.add(defaultLocale);
  for (const d of domains) {
    const own = d.localePrefix || mode;
    if (!hasPrefixes(own)) for (const l of d.locales) u.add(l);
    else if (prefixUse(own, true) !== 1) u.add(d.defaultLocale);
  }
  return u.size > 1 ? [...u] : undefined;
}

/**
 * The `domains` behaviour, for `use: [domains()]` (Next) and the build template (Nuxt): before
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
        const here = domainOf(list, host);
        return {
          // the host's mode only where the domain has its own
          scope: here && {
            defaultLocale: here.defaultLocale,
            locales: here.locales,
            ...(here.localePrefix && { localePrefix: here.localePrefix }),
          },
          origin: here ? originOf(here, request.protocol) : "",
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
