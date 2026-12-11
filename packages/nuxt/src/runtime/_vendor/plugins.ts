// GENERATED from packages/locale-routing/src/plugins.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { routingError } from "./validate";
import { BUILTIN } from "./brand";
import { checkLinkOrigin, validateDomains } from "./plugin-checks";
import { unprefixedLocales, type DestOf, type LocalePrefixMode, type RoutingShape } from "./url";
import type { CompiledPathnames, PageRef } from "./pathnames";
import type { DomainConfig } from "./domains";

// ---------------------------------------------------------------------------
// The two plugin hooks of the middleware (where it scopes the request, before it selects a
// locale, and where it adds headers to a continued response; zero bytes for the unused): behaviour an app may not use lives in its own
// module (`domains.ts`, `alternate-links.ts`) and reaches the middleware only as a value the
// app imports: `use` is a key of the ROUTING object, so every URL producer and the
// middleware read the same plugins. Next: `defineRouting({ …, domains, use: [domains()] })` and
// `createMiddleware({ ...routing, use: [...routing.use, alternateLinks({ origin })] })`
// (`alternateLinks` is middleware-only); Nuxt's build template selects them by the module keys.
// This file holds the types, the composer and the checks, no behaviour.
// ---------------------------------------------------------------------------

/** The routing a plugin is set up with: the generator's shape plus the data plugins read. */
export interface PluginRouting extends RoutingShape {
  readonly locales: readonly string[];
  /** `routing.domains`; the data stays in `defineRouting`, the behaviour is a plugin */
  readonly domains?: readonly DomainConfig[];
  /** an adapter option: read `X-Forwarded-Host` */
  readonly trustForwardedHost?: boolean;
  /** the plugins (a key of the routing object; the middleware adds its own) */
  readonly use?: readonly RoutingPlugin[];
}

/** What the adapter tells the plugins about a request. */
export interface RequestInfo {
  /** a request header by its lower-case name (`host`, `x-forwarded-host`) */
  header(name: string): string | null | undefined;
  /** the protocol of absolute URLs: `"https:"`; in development the request's own */
  readonly protocol: string;
  /** the app's base path, prepended to absolute URLs (Next's `basePath`, Nuxt's `app.baseURL`) */
  readonly basePath?: string;
}

/** The request-scope hook's answer, before selection. */
export interface RequestScope {
  /**
   * `selectLocale`'s `scope`: the host's locales and default, and its mode where the domain has
   * its own `localePrefix`; absent: the configured ones
   */
  readonly scope?: {
    defaultLocale: string;
    locales: readonly string[];
    localePrefix?: LocalePrefixMode;
  };
  /** the destination of every URL of the request (`finishUrl`'s `dest`); absent: this host */
  readonly destOf?: DestOf;
  /**
   * the `domains` plugin's: the request's configured origin (the protocol and the CONFIGURED
   * host, never request text), `""` on a host that is no domain; absent without domains. What
   * an adapter hands its server rendering (Next's `x-comvi-domain` token).
   */
  readonly origin?: string;
}

/** The continued-response hook's input: a continued response (`next()` or a rewrite, never a redirect). */
export interface ContinuedInfo {
  /** the locale the response renders in */
  readonly locale: string;
  /** the page the request resolved to (`t: 0`, after a reselection too); absent: off the map */
  readonly ref?: PageRef;
  /** the request's path without its locale prefix (read when `ref` is absent) */
  readonly path: string;
}

/** What one plugin adds. */
export interface RoutingHooks {
  /**
   * The locales that share the one unprefixed route table (validation and `resolvePath`), when
   * the plugin widens it
   */
  readonly unprefixed?: readonly string[];
  /** the request-scope hook, before selection */
  readonly scope?: (request: RequestInfo) => RequestScope;
  /** the continued-response hook: response headers to set */
  readonly continued?: (
    request: RequestInfo,
    scope: RequestScope,
    info: ContinuedInfo,
  ) => Record<string, string> | undefined;
}

/**
 * An entry of `use` (Next) or a build-template selection (Nuxt). Only the built-in values are
 * accepted (`checkUse`, by an internal brand): `use` is no public plugin API.
 */
export interface RoutingPlugin {
  /** the routing key the plugin implements: data under it without the plugin is an error */
  readonly name: "domains" | "alternateLinks";
  /** the middleware's two points, set up once */
  setup(routing: PluginRouting, compiled: CompiledPathnames | undefined): RoutingHooks;
  /**
   * URL producers (`pageUrl`, `formatUrl`, `alternatesOf` take its `dest`): the destination of a
   * URL in a locale for a request on `host`, or `undefined` (nothing to change). Reached only
   * through the plugin value ({@link routingDest}), so no URL producer imports its module.
   */
  destOf?(
    routing: PluginRouting,
    host: string | undefined,
    protocol: string,
    basePath?: string,
  ): DestOf | undefined;
  /** `alternateLinks`' `origin` option, as data: {@link checkUse} checks it (`link_origin`) */
  readonly origin?: string;
  readonly [BUILTIN]?: true;
}

/** The composed hooks: the adapter's two single call sites, and `U`. */
export interface RoutingPlugins {
  /** `U`: the domains plugin's, else {@link unprefixedLocales} */
  readonly unprefixed: readonly string[] | undefined;
  /** the request-scope hook, before `selectLocale`: pass `scope` to it, `destOf(locale, op)` to `finishUrl` */
  scope(request: RequestInfo): RequestScope;
  /**
   * the continued-response hook: the headers of a CONTINUED response, the one rule for both adapters: call
   * it for every response the middleware continues (`next()` or a rewrite) of a page that is
   * enabled (`t: 0`, a reselected one included) or a path off the map; never for a redirect,
   * the routing's own 404 (a page `false` in the locale, a page outside i18n with a prefix) or
   * a bypassed page outside i18n.
   */
  continued(request: RequestInfo, scope: RequestScope, info: ContinuedInfo): Record<string, string>;
}

/**
 * The public form of `use`, written ONCE for every error that shows it (the form the plugins
 * are written in).
 */
export const USE_LIST = "a list of the imported plugins (`domains()`, `alternateLinks()`)";
/** Where `alternateLinks` goes, for the `unknown_key` of a top-level `alternateLinks`. */
export const ALTERNATE_LINKS_HINT =
  "put `alternateLinks()` in `createMiddleware`'s `use`: `createMiddleware({ ...routing, use: [...routing.use, alternateLinks()] })`";

/**
 * Check `use` against the routing (development and build only; it imports no plugin code):
 * each entry one of the built-in plugin values (by the internal brand); in the
 * ROUTING's `use` (`place: "routing"`, what the client sees) no middleware-only plugin
 * (`alternateLinks`: `use_place`); `domains` data without the `domains` plugin is
 * `use_missing` (the data stays in the routing, the behaviour is imported), the plugin without
 * the data `use_unused`. Then each
 * plugin's configuration (`validateDomains`, {@link checkLinkOrigin}), in development and in the
 * build alike: the adapters call it where a build checks (Next: the server `defineRouting`).
 */
export function checkUse(
  routing: Omit<PluginRouting, "locales" | "defaultLocale" | "localePrefix"> &
    Partial<PluginRouting> & { domains?: unknown },
  use: unknown,
  pkg: string,
  place: "routing" | "middleware" = "middleware",
): void {
  if (use !== undefined && !Array.isArray(use))
    throw routingError(pkg, "invalid_type", "`use`", " " + USE_LIST);
  const list = (use as RoutingPlugin[] | undefined) || [];
  list.forEach((p, i) => {
    // the uncalled function (`use: [domains]`): show the call (no alias)
    if (typeof p === "function")
      throw routingError(
        pkg,
        "invalid_type",
        "`use[" + i + "]`",
        " a called plugin: write `" + ((p as { name?: string }).name || "plugin") + "()`",
      );
    if (!p || p[BUILTIN] !== true)
      throw routingError(pkg, "invalid_value", "`use[" + i + "]`", " domains(), alternateLinks()");
    if (place === "routing" && p.name === "alternateLinks")
      throw routingError(pkg, "use_place", "`use[" + i + "]` (alternateLinks)");
  });
  const d = routing.domains;
  const withData = Array.isArray(d) && d.length > 0;
  const at = list.findIndex((p) => p.name === "domains");
  if (withData && at < 0)
    throw routingError(pkg, "use_missing", "`domains`", ": `use: [domains()]`");
  if (!withData && at >= 0)
    throw routingError(pkg, "use_unused", "`use[" + at + "]` (domains())", ": add `domains`");
  // each plugin's configuration, by its name: one place, not folded by `__DEV__`, so the build
  // phase checks it too; the plugin values (what a bundle ships) carry no check
  for (const p of list)
    if (p.name === "domains")
      validateDomains(d, (routing.locales || []) as string[], pkg, "", true);
    else checkLinkOrigin(p.origin, routing, pkg);
}

/**
 * THE destination function of a routing for URL producers: the `destOf` of the first
 * plugin in `routing.use` that has one (the `domains` plugin), for a request on `host`; else
 * `undefined` (no domains: no `dest`). The client passes the page's host, the server the
 * request's (`requestHost`), and `protocol` (`"https:"`; in development the request's).
 */
export function routingDest(
  routing: PluginRouting,
  host: string | undefined,
  protocol: string,
  basePath?: string,
): DestOf | undefined {
  for (const p of routing.use || [])
    if (p.destOf) return p.destOf(routing, host, protocol, basePath);
  return undefined;
}

/**
 * Set the plugins up once (at `createMiddleware`, at Nuxt's server start) and compose their
 * hooks. Without plugins: `U` as before, an empty scope, no headers.
 */
export function routingPlugins(
  use: readonly RoutingPlugin[] | undefined,
  routing: PluginRouting,
  compiled: CompiledPathnames | undefined,
): RoutingPlugins {
  const hooks = (use || []).map((p) => p.setup(routing, compiled));
  const own = hooks.find((h) => h.unprefixed);
  return {
    unprefixed: own ? own.unprefixed : unprefixedLocales(routing.localePrefix, routing.locales),
    scope(request) {
      let out: RequestScope = {};
      for (const h of hooks) if (h.scope) out = { ...out, ...h.scope(request) };
      return out;
    },
    continued(request, scope, info) {
      let out: Record<string, string> = {};
      for (const h of hooks)
        if (h.continued) out = { ...out, ...h.continued(request, scope, info) };
      return out;
    },
  };
}
