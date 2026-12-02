/**
 * `#build/comvi.hosts` for an app WITH `comvi.domains` or `comvi.alternateLinks`: the request's
 * answers (`hosts.ts`) for the host the page is on. The host is the SAME on the server and in
 * the browser: the server resolves it from the request (`Host`; `X-Forwarded-Host` with
 * `trustForwardedHost`) and hands it over in the payload; the browser reads that value (its own
 * `location.host` only without a server render), so hydration renders the hrefs the server did.
 */
import {
  createError,
  useNuxtApp,
  useRequestHeaders,
  useRequestURL,
  useRuntimeConfig,
  useState,
} from "#app";
import type { CompiledPathnames, RoutingPlugin, RoutingShape } from "../_vendor/locale-routing";
import { hostsFor, type HostsData, type RequestHosts } from "./hosts";

export function appHosts(use: readonly RoutingPlugin[], data: HostsData) {
  const hosts = hostsFor(use, data);
  /** The no-`Host` warning is printed once per server process. */
  let warned = false;
  /** One setup per app (per request on the server), not per caller. */
  const memo = new WeakMap<object, RequestHosts>();
  return function useHosts(
    routing: RoutingShape & { readonly locales: readonly string[] },
    compiled?: CompiledPathnames,
  ): RequestHosts {
    const app = useNuxtApp();
    const known = memo.get(app);
    if (known) return known;
    // With domains a page is rendered for the host that asked: a prerendered page would serve
    // the prerenderer's host to every domain. The module turns this answer into a build error
    // (`domain_static`); a server route that renders no page is not concerned.
    if (import.meta.server && import.meta.prerender && data.domains?.length)
      throw createError({ statusCode: 500, statusMessage: PRERENDER_REFUSED, fatal: true });
    const state = useState<string | undefined>("comvi:host");
    // The server stores the CONFIGURED domain the request's host matched, `""` for any other
    // host (or none: a cached render without `Host`), so a request's raw `Host` never reaches
    // the payload; the browser then renders as the server did. Its own `location.host` only
    // without a server render.
    if (import.meta.server && state.value === undefined) {
      const read = hosts.host((name) => useRequestHeaders(["host", "x-forwarded-host"])[name]);
      const known =
        read && data.domains?.find((d) => d.domain.toLowerCase() === read.toLowerCase());
      state.value = known ? known.domain : "";
      // No `Host` at all: a cache wrapper rendered the page (the build refuses every cache
      // rule it can see; this is one it could not), in production too, once.
      if (!read && data.domains?.length && !warned) {
        warned = true;
        console.warn(
          "[@comvi/nuxt] a page rendered with no `Host` header under `comvi.domains`: it renders as without domains, and a cache that stored it serves it on every domain. Remove the cache rule of the page.",
        );
      } else if (import.meta.dev && read && data.domains?.length && !known)
        console.warn(
          `[@comvi/nuxt] a page rendered for the host "${read ?? ""}", which is no domain of \`comvi.domains\`: it renders as without domains. A cache that serves one render to every host (\`routeRules\` swr, isr, cache) cannot be used with domains.`,
        );
    } else if (!import.meta.server) state.value ??= location.host;
    // `https:`; in development the request's own.
    const protocol = import.meta.dev ? useRequestURL().protocol : "https:";
    const basePath = (useRuntimeConfig().app?.baseURL ?? "/").replace(/\/+$/, "");
    const out = hosts.request(routing, state.value, protocol, basePath, compiled);
    memo.set(app, out);
    return out;
  };
}

/** The status text of a page a prerender asked for under `comvi.domains` (the module reads it). */
export const PRERENDER_REFUSED = "comvi domain_static";
