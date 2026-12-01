import {
  domains as plugin,
  requestHost,
  type RoutingPlugin as Plugin,
  type RequestInfo,
} from "@comvi/locale-routing";
import type { RoutingPlugin } from "./types";

/**
 * The core's plugin, its request scope also naming the request's configured domain (`""` for
 * another host), which the middleware hands Server Components. A function marked pure, so an
 * app that does not import `domains` keeps none of this (or of the core's domains code).
 */
function withOrigin(plugin: Plugin): Plugin {
  return {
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
          // the configured host (the scope matched it), else "": a token, not a URL
          return { ...found, domain: found.scope ? host : "" };
        },
      };
    },
  };
}

/**
 * Domains per locale (routing contract 5.4): put it in the routing's `use` beside the
 * `domains` data, `defineRouting({ …, domains: [...], use: [domains] })`. An app without it
 * ships none of its code.
 */
export const domains = /* @__PURE__ */ withOrigin(plugin) as unknown as RoutingPlugin;
