import { domains as plugin } from "@comvi/locale-routing";
import type { RoutingPlugin } from "./types";

/**
 * Domains per locale (routing contract 5.4): put it in the routing's `use` beside the
 * `domains` data, `defineRouting({ …, domains: [...], use: [domains()] })`. An app without it
 * ships none of its code. Its request scope names the request's configured domain (`""` for
 * another host), which the middleware hands Server Components as a token. A call, like
 * `alternateLinks()`, so options can be added later; it takes none today.
 */
export function domains(): RoutingPlugin {
  return plugin as unknown as RoutingPlugin;
}
