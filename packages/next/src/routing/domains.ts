import {
  domains as plugin,
  requestHost,
  type RoutingPlugin as Plugin,
  type RequestInfo,
} from "@comvi/locale-routing";
import type { RoutingPlugin } from "./types";

const wrapped: Plugin = {
  ...plugin,
  setup(routing, compiled) {
    const hooks = plugin.setup(routing, compiled);
    const scope = hooks.scope;
    if (!scope) return hooks;
    return {
      ...hooks,
      scope(request: RequestInfo) {
        const found = scope(request);
        const host = requestHost(
          request.header("host"),
          request.header("x-forwarded-host"),
          routing.trustForwardedHost,
        );
        return { ...found, origin: found.scope ? request.protocol + "//" + host : "" };
      },
    };
  },
};

/**
 * Domains per locale (routing contract 5.4): put it in the routing's `use` beside the
 * `domains` data, `defineRouting({ …, domains: [...], use: [domains] })`. An app without it
 * ships none of its code.
 */
export const domains: RoutingPlugin = wrapped;
