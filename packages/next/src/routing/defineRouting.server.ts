import type { Pathnames, Routing, RoutingConfig } from "./types";
import { checkRouting, makeRouting } from "./defineRouting";

/**
 * `defineRouting` of the server build (the `react-server` condition): the same object, and
 * it checks the configuration in production too, so a bad config fails `next build` (the
 * app's routing module is evaluated by its Server Components). The Edge middleware and the
 * client build use `./defineRouting`, which checks in development only. Production errors
 * carry a code (`ROUTING_ERRORS`, listed in the README); development, the full sentence.
 */
export function defineRouting<const C extends RoutingConfig>(
  config: C & RoutingConfig<C["locales"][number]>,
): Routing<
  C["locales"][number],
  C["pathnames"] extends Pathnames<C["locales"][number]> ? C["pathnames"] : {}
> {
  const routing = makeRouting(config);
  checkRouting(routing);
  return routing as never;
}
