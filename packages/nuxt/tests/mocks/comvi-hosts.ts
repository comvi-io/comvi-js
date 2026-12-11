import { appHosts } from "../../src/runtime/routing/use-hosts";
import { hostsFor, type HostsData } from "../../src/runtime/routing/hosts";
import * as none from "../../src/runtime/routing/no-hosts";
import {
  alternateLinks,
  domains,
  type RoutingPlugin,
} from "../../src/runtime/_vendor/locale-routing";

/**
 * Stand-in for `#build/comvi.hosts` and Nitro's `#comvi/hosts` (src/module.ts): `no-hosts`
 * unless a test sets the module keys, then the module's own selection (`domains` on both
 * sides, `alternateLinks` on the server), as the template writes it.
 */
let current: ReturnType<typeof appHosts> = none.useHosts;
export let hosts: ReturnType<typeof hostsFor> | undefined;

export const useHosts: ReturnType<typeof appHosts> = (...a) => current(...a);

export function setHosts(
  keys: {
    domains?: HostsData["domains"];
    trustForwardedHost?: boolean;
    alternateLinks?: true | { origin: string };
  } = {},
  server = true,
) {
  const use: RoutingPlugin[] = [];
  if (keys.domains?.length) use.push(domains);
  if (keys.alternateLinks && server)
    use.push(alternateLinks(keys.alternateLinks === true ? {} : keys.alternateLinks));
  const data = { domains: keys.domains, trustForwardedHost: keys.trustForwardedHost };
  current = keys.domains?.length || keys.alternateLinks ? appHosts(use, data) : none.useHosts;
  hosts = keys.domains?.length ? hostsFor([domains], data) : undefined;
}
