/**
 * `#build/comvi.hosts` for an app WITH `comvi.domains` or `comvi.alternateLinks`: the request's
 * answers (`hosts.ts`) for the host the page is on. The host is the SAME on the server and in
 * the browser: the server resolves it from the request (`Host`; `X-Forwarded-Host` with
 * `trustForwardedHost`) and hands it over in the payload; the browser reads that value (its own
 * `location.host` only without a server render), so hydration renders the hrefs the server did.
 */
import { useRequestHeaders, useRequestURL, useRuntimeConfig, useState } from "#app";
import type { CompiledPathnames, RoutingPlugin, RoutingShape } from "../_vendor/locale-routing";
import { hostsFor, type HostsData, type RequestHosts } from "./hosts";

export function appHosts(use: readonly RoutingPlugin[], data: HostsData) {
  const hosts = hostsFor(use, data);
  return function useHosts(
    routing: RoutingShape & { readonly locales: readonly string[] },
    compiled?: CompiledPathnames,
  ): RequestHosts {
    const state = useState<string | undefined>("comvi:host");
    if (import.meta.server)
      state.value ??= hosts.host((name) => useRequestHeaders(["host", "x-forwarded-host"])[name]);
    else state.value ??= location.host;
    // `https:`; in development the request's own (routing contract 5.4).
    const protocol = import.meta.dev ? useRequestURL().protocol : "https:";
    const basePath = (useRuntimeConfig().app?.baseURL ?? "/").replace(/\/+$/, "");
    return hosts.request(routing, state.value, protocol, basePath, compiled);
  };
}
