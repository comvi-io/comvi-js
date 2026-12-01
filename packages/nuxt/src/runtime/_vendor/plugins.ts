// GENERATED from packages/locale-routing/src/plugins.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { routingError } from "./validate";
import { unprefixedLocales, type DestOf, type RoutingShape } from "./url";
import type { CompiledPathnames, PageRef } from "./pathnames";
import type { DomainConfig } from "./domains";

// ---------------------------------------------------------------------------
// The two plugin points of the middleware (design note B.7, D.1 steps 1 and 9; routing
// contract 5.12 "zero bytes for the unused"): behaviour an app may not use lives in its own
// module (`domains.ts`, `alternate-links.ts`) and reaches the middleware only as a value the
// app imports: Next `createMiddleware({ ...routing, use: [domains, alternateLinks] })`, Nuxt's
// build template by the module keys. This file holds the types and the composer, no behaviour.
// ---------------------------------------------------------------------------

/** The routing a plugin is set up with: the generator's shape plus the data plugins read. */
export interface PluginRouting extends RoutingShape {
  readonly locales: readonly string[];
  /** `routing.domains` (5.4); the data stays in `defineRouting`, the behaviour is a plugin */
  readonly domains?: readonly DomainConfig[];
  /** an adapter option (5.4): read `X-Forwarded-Host` */
  readonly trustForwardedHost?: boolean;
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

/** Point 1's answer, before selection (D.1 step 1). */
export interface RequestScope {
  /** `selectLocale`'s `scope`: the host's locales and default; absent: the configured ones */
  readonly scope?: { defaultLocale: string; locales: readonly string[] };
  /** the destination of every URL of the request (`finishUrl`'s `dest`); absent: this host */
  readonly destOf?: DestOf;
}

/** Point 2's input: a continued response (`next()` or a rewrite, never a redirect). */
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
  /** `U` of design note B.1 (validation and `resolvePath`), when the plugin widens it */
  readonly unprefixed?: readonly string[];
  /** point 1 */
  readonly scope?: (request: RequestInfo) => RequestScope;
  /** point 2: response headers to set */
  readonly continued?: (
    request: RequestInfo,
    scope: RequestScope,
    info: ContinuedInfo,
  ) => Record<string, string> | undefined;
}

/** An entry of `use` (Next) or a build-template selection (Nuxt). */
export interface RoutingPlugin {
  /** the routing key the plugin implements: data under it without the plugin is an error */
  readonly name: "domains" | "alternateLinks";
  setup(routing: PluginRouting, compiled: CompiledPathnames | undefined): RoutingHooks;
}

/** The composed hooks: the adapter's two single call sites, and `U`. */
export interface RoutingPlugins {
  /** `U`: the domains plugin's, else {@link unprefixedLocales} */
  readonly unprefixed: readonly string[] | undefined;
  /** point 1, before `selectLocale`: pass `scope` to it, `destOf(locale, op)` to `finishUrl` */
  scope(request: RequestInfo): RequestScope;
  /**
   * point 2: the headers of a CONTINUED response, the one rule of 5.9 for both adapters: call
   * it for every response the middleware continues (`next()` or a rewrite) of a page that is
   * enabled (`t: 0`, a reselected one included) or a path off the map; never for a redirect,
   * the routing's own 404 (a page `false` in the locale, a page outside i18n with a prefix) or
   * a bypassed page outside i18n.
   */
  continued(request: RequestInfo, scope: RequestScope, info: ContinuedInfo): Record<string, string>;
}

/**
 * Check `use` (Next) against the routing: each entry a plugin; data whose behaviour is a plugin
 * (`domains` non-empty) without that plugin is `use_missing` (5.12: the data stays in
 * `defineRouting`, the behaviour is imported). Nuxt passes the plugins its module keys select.
 */
export function checkUse(routing: { domains?: unknown }, use: unknown, pkg: string): void {
  if (use !== undefined && !Array.isArray(use))
    throw routingError(pkg, "invalid_value", "`use`", " an array of the imported functions");
  const names = ((use as RoutingPlugin[] | undefined) || []).map((p, i) => {
    if (!p || typeof p.setup !== "function")
      throw routingError(pkg, "invalid_value", "`use[" + i + "]`", " domains, alternateLinks");
    return p.name;
  });
  const d = routing.domains;
  if (Array.isArray(d) && d.length && !names.includes("domains"))
    throw routingError(pkg, "use_missing", "`domains`", ": `use: [domains]`");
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
