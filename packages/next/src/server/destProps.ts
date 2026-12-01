import { routingDest, routingPlugins, type PluginRouting } from "@comvi/locale-routing";
import type { RoutingConfig } from "../routing/types";
import type { DestTable } from "../routing/context";

/**
 * What the server `<I18nProvider>` hands the browser's routing provider (routing contract 5.4):
 * the routing as data (no `use`, whose plugins are functions a Client Component cannot receive,
 * and no `domains`, whose behaviour the browser does not need), and with domains the
 * destination of every locale's URL from the request's domain (`origin`, from the middleware:
 * `https://a.test`, `""` for an unknown host), per operation, plus the shared unprefixed
 * locales. Data only: the browser ships no domains code and reads no host, and the server
 * render and the hydrating render compute the same hrefs from it.
 */
export function destProps(
  routing: RoutingConfig,
  origin: string | null | undefined,
  basePath = "",
): { routing: RoutingConfig; dest?: DestTable } {
  // nothing to leave out: the same object (no copy per render)
  if (!routing.use && !routing.domains) return { routing };
  const { use, domains: _domains, ...plain } = routing;
  const shape = routing as unknown as PluginRouting;
  const at = origin ? origin.indexOf("//") : -1;
  const destOf = routingDest(
    shape,
    at > 0 ? origin!.slice(at + 2) : undefined,
    at > 0 ? origin!.slice(0, at) : "https:",
    basePath,
  );
  if (!destOf) return { routing: plain };
  const t: DestTable["t"] = {};
  for (const l of routing.locales) t[l] = [destOf(l, 0), destOf(l, 1), destOf(l, 2)];
  const u = routingPlugins(use as PluginRouting["use"], shape, undefined).unprefixed;
  return { routing: plain, dest: u ? { t, u } : { t } };
}
