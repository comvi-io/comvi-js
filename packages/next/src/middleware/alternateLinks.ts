import { alternateLinks as plugin } from "@comvi/locale-routing";
import type { RoutingPlugin } from "../routing/types";

/** The options of {@link alternateLinks}. */
export interface AlternateLinksOptions {
  /**
   * The app's origin (`https://example.com`, a port where it is not the scheme's), required
   * WITHOUT `domains`: the header's absolute URLs are built on it, never on a request header
   * (a reflected `Host` behind a shared cache would let a client poison the hreflang others
   * get). With `domains` call `alternateLinks()` without options: each URL is on its locale's
   * configured domain.
   */
  readonly origin: string;
}

/**
 * The `Link` header of routing contract 5.9 (`<url>; rel="alternate"; hreflang="…"`, absolute,
 * `x-default` included, no locale where the page is `false`), on every response the middleware
 * continues (`next()` or a rewrite) of a page it serves. Middleware-only: put it in
 * `createMiddleware`'s `use`, not the routing's.
 *
 * @example
 * ```ts
 * export default createMiddleware({
 *   ...routing,
 *   use: [...(routing.use ?? []), alternateLinks({ origin: "https://example.com" })],
 * });
 * ```
 */
export const alternateLinks: (options?: AlternateLinksOptions) => RoutingPlugin = plugin;
