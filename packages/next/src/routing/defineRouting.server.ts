import type { Pathnames, Routing, RoutingConfig, RoutingPlugin } from "./types";
import { makeRouting } from "./defineRouting";
import { checkRouting } from "./checkRouting";
import { checkRequiredRouting } from "@comvi/locale-routing";

declare const __DEV__: boolean;

/**
 * `defineRouting` of the server build (the `react-server` condition): the same object. It
 * checks the configuration in development and during `next build`, so a bad config fails the
 * build (the app's routing module is evaluated by its Server Components while Next collects
 * page data and prerenders); it never checks at production runtime. The client build uses
 * `./defineRouting`, which checks in development only. Build errors carry a code
 * (`ROUTING_ERRORS`, listed in the README); development, the full sentence.
 */
export function defineRouting<const C extends RoutingConfig>(
  config: C & RoutingConfig<C["locales"][number]>,
): Routing<
  C["locales"][number],
  C["pathnames"] extends Pathnames<C["locales"][number]> ? C["pathnames"] : {}
> & { readonly use: readonly RoutingPlugin[] } {
  const checks =
    __DEV__ ||
    (process.env.NEXT_RUNTIME !== "edge" && process.env.NEXT_PHASE === "phase-production-build");
  // The two required keys first, always (cheap): `makeRouting` reads `locales` as a list of codes.
  checkRequiredRouting(config, "@comvi/next");
  const routing = makeRouting(config);
  // Development, and `next build` (Next sets `NEXT_PHASE` in the process and in every build
  // worker that evaluates the app's modules), so a bad map
  // fails the build. Never at production runtime: a big map costs real time to check
  // (200 pages × 20 locales: about 3 s under `never`), and production runs what the build
  // accepted.
  // The middleware/proxy build is never evaluated during `next build` and never checks at
  // runtime. On the Edge runtime (Next 15 `middleware.ts`) `NEXT_RUNTIME` is inlined as "edge",
  // so the bundler drops the check and the validator from that graph. On the Node runtime
  // (Next 16 `proxy.ts`, its default) it is inlined as "nodejs" and `NEXT_PHASE` is read at
  // runtime, so the validator stays in the bundle but never runs (`NEXT_PHASE` is unset there);
  // see the fw-next-proxy-node row of scripts/size-budgets.json.
  if (checks) checkRouting(routing, config);
  return routing as never;
}
