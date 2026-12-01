import { routingDest, routingPlugins, type PluginRouting } from "@comvi/locale-routing";
import { helperProtocol } from "../routing/headers";
import type { RoutingConfig } from "../routing/types";
import type { DestTable } from "../routing/context";

/**
 * What the server `<I18nProvider>` hands the browser's routing provider (routing contract 5.4):
 * the routing as data (no `use`, whose plugins are functions a Client Component cannot receive,
 * and no `domains`, whose behaviour the browser does not need), and with domains the
 * destination of every locale's URL from the request's domain, plus the shared unprefixed
 * locales. `domain` is a token (the middleware's header): it counts only when it is the host of
 * a CONFIGURED domain (compared without case); any other value is the unknown host. It is never
 * parsed for a scheme or an authority, and the protocol is the server's own rule. Data only: the browser ships no domains code and reads no host, and the server
 * render and the hydrating render compute the same hrefs from it.
 */
export function destProps(
  routing: RoutingConfig,
  domain: string | null | undefined,
  basePath = "",
): { routing: RoutingConfig; dest?: DestTable } {
  // nothing to leave out: the same object (no copy per render)
  if (!routing.use && !routing.domains) return { routing };
  const { use, domains: _domains, ...plain } = routing;
  const shape = routing as unknown as PluginRouting;
  const token = typeof domain === "string" ? domain.toLowerCase() : "";
  const known = (routing.domains || []).find((d) => d.domain.toLowerCase() === token);
  const destOf = routingDest(shape, known && known.domain, helperProtocol(), basePath);
  if (!destOf) return { routing: plain };
  const t: DestTable["t"] = {};
  for (const l of routing.locales) t[l] = [destOf(l, 0), destOf(l, 1), destOf(l, 2)];
  const u = routingPlugins(use as PluginRouting["use"], shape, undefined).unprefixed;
  return { routing: plain, dest: u ? { t, u } : { t } };
}
