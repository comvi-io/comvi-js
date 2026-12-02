import { useHosts } from "#build/comvi.hosts";
import { compiledMap } from "#build/comvi.pathnames";
import { routingOf, type RoutingConfig } from "../routing/names";
import type { RequestHosts } from "../routing/hosts";
import { routing as baked } from "#build/comvi.routing";

/**
 * The routing every URL helper and the route middleware read: the options baked into the build
 * (`#build/comvi.routing`), and
 * with `comvi.domains` the destination of a URL in a locale for the host the page is on;
 * `hosts`, the request's answers (`#build/comvi.hosts`: nothing without the module keys).
 */
export function useRouting(): { routing: RoutingConfig; hosts: RequestHosts } {
  const base = routingOf(baked);
  const hosts = useHosts(base, compiledMap());
  return {
    routing: hosts.destOf ? { ...base, destOf: hosts.destOf, oneUrl: hosts.oneUrl } : base,
    hosts,
  };
}
