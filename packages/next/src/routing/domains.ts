import {
  domains as plugin,
  requestHost,
  type RoutingPlugin as Plugin,
  type RequestInfo,
} from "@comvi/locale-routing";
import type { RoutingPlugin } from "./types";

/**
 * The request header the middleware hands a Server Component the request's domain in: the
 * origin (`https://example.de`) when the host is a configured domain, `""` for another host (a
 * client's own value is replaced). Read by the server `<I18nProvider>` for the links it renders.
 */
export const ORIGIN_HEADER = "x-comvi-origin";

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
