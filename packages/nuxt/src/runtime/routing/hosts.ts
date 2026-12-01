/**
 * The behaviour of `comvi.domains` and `comvi.alternateLinks` (routing contract 5.4, 5.9), set
 * up from the plugins the build template selects by the module keys: `#build/comvi.hosts` (the
 * app, `use-hosts.ts`) and `#comvi/hosts` (Nitro) import this file only when a key is set, so
 * an app without them ships none of it (5.12, zero bytes for the unused). No Nuxt composable
 * here: Nitro imports it too.
 */
import {
  domainRedirectUrl,
  oneLocalePerUrl,
  type Alternates,
  requestHost,
  routingPlugins,
  type CompiledPathnames,
  type ContinuedInfo,
  type DestOf,
  type DomainConfig,
  type PageRef,
  type RequestInfo,
  type RoutingPlugin,
  type RoutingShape,
} from "../_vendor/locale-routing";

/** What the module writes into the template beside the plugins. */
export interface HostsData {
  readonly domains?: readonly DomainConfig[];
  readonly trustForwardedHost?: boolean;
}

/** A request's answers: the host's scope, every URL's destination, the `Link` header. */
export interface RequestHosts {
  /** `selectLocale`'s `scope`: the host's locales and default; absent: an unknown host */
  readonly scope?: { defaultLocale: string; locales: readonly string[] };
  /** the destination of a URL in a locale (`finishUrl`'s `dest`); absent: no domains */
  readonly destOf?: DestOf;
  /** with domains, one hreflang per URL (the core's `oneLocalePerUrl`) */
  readonly oneUrl?: (alternates: Alternates) => Alternates;
  /** the absolute, prefixed URL of a page on another domain (5.4), or `undefined`: this host */
  away?(path: string, locale: string): string | undefined;
  /** the headers of a continued response (5.9's one rule), on the server */
  continued?(info: ContinuedInfo): Record<string, string>;
}

type Routing = RoutingShape & { readonly locales: readonly string[] };

export function hostsFor(use: readonly RoutingPlugin[], data: HostsData) {
  return {
    /** The request's host by the one rule (`Host`; `X-Forwarded-Host` with `trustForwardedHost`). */
    host: (header: (name: string) => string | null | undefined): string | undefined =>
      requestHost(header("host"), header("x-forwarded-host"), data.trustForwardedHost),
    /** A configured domain (exact, port included, without case). */
    known: (host: string | undefined): boolean =>
      !!host && !!data.domains?.some((d) => d.domain.toLowerCase() === host.toLowerCase()),
    /** Set up once per request (cheap: closures), for a request on `host`. */
    request(
      routing: Routing,
      host: string | undefined,
      protocol: string,
      basePath: string,
      compiled?: CompiledPathnames,
    ): RequestHosts {
      const shape = { ...routing, ...data, use };
      const plugins = routingPlugins(use, shape, compiled);
      // The host is resolved already: the plugins read it as `Host`.
      const request: RequestInfo = {
        header: (name) => (name === "host" ? host : undefined),
        protocol,
        basePath,
      };
      const scope = plugins.scope(request);
      const destOf = scope.destOf;
      return {
        scope: scope.scope,
        destOf,
        oneUrl: destOf && ((alternates) => oneLocalePerUrl(alternates, destOf)),
        away(path, locale) {
          const dest = destOf && destOf(locale, 0);
          return dest && dest.o ? domainRedirectUrl(shape, path, locale, dest) : undefined;
        },
        continued: (info: { locale: string; ref?: PageRef; path: string }) =>
          plugins.continued(request, scope, info),
      };
    },
  };
}
