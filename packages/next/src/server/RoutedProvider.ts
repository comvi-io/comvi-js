// Bare, as Next documents it (this module is in the `react-server` build only).
import { headers } from "next/headers";
import { createElement, Fragment, Suspense, type ReactElement, type ReactNode } from "react";
import { handover } from "@comvi/core/ssr";
import { RoutedBoundary } from "../routing/Boundary";
import { MapCookieRule } from "../client/MapCookieRule";
import type { RoutingConfig } from "../routing/types";
import type { DestTable } from "../routing/context";
import type { ServerSettings } from "../client/I18nProvider";
import { checkProps, settings, type ServerI18nProviderProps } from "./I18nProvider";
import { destProps, soleDomain } from "./destProps";
import { basePath, DOMAIN_HEADER } from "../routing/headers";

declare const __DEV__: boolean;

/** The routed provider's props: the root provider's, and the routing of `defineRouting()`. */
export interface RoutedI18nProviderProps extends ServerI18nProviderProps {
  /**
   * The routing of `defineRouting()`. The server reads it (domains, the map's cookie rule); the
   * browser reads the routing `withComvi()` generated from the same file, so none of it travels
   * in the page's payload.
   */
  routing: RoutingConfig;
}

type Base = { payload: ReturnType<typeof handover>; settings: ServerSettings };

/**
 * The provider of a routed server boundary (`@comvi/next/navigation`): the root provider's
 * boundary under the routing provider `<Link>` and the navigation hooks read. The browser gets
 * the routing from the module `withComvi()` generates (`@comvi/next/routing-data`), and from
 * the server only the request's data: with domains, the destinations of the request's domain.
 *
 * @example
 * ```tsx
 * import { I18nProvider } from "@comvi/next/navigation";
 *
 * const { i18n } = await getI18n({ locale });
 * <I18nProvider i18n={i18n} routing={routing}>{children}</I18nProvider>
 * ```
 */
export function I18nProvider(props: RoutedI18nProviderProps): ReactElement {
  const { i18n, routing, children } = props;
  if (__DEV__) checkProps(props, true);
  const base: Base = { payload: handover(i18n), settings: settings(i18n) };
  // With a map the browser needs the core's cookie rule (and the matcher): a client reference
  // of its own. It reads `usePathname()`, a dynamic hole under Cache Components on a page
  // without `generateStaticParams`: inside its own `<Suspense>` (it renders nothing, so no
  // fallback) the prerender of such a page passes.
  if (routing.pathnames && Object.keys(routing.pathnames).length)
    return createElement(
      Fragment,
      null,
      createElement(Suspense, null, createElement(MapCookieRule)),
      withRouting(base, routing, children),
    );
  return withRouting(base, routing, children);
}

/** The routed boundary, with domains the request's destinations. */
function withRouting(base: Base, routing: RoutingConfig, children?: ReactNode): ReactElement {
  // With domains the links depend on the request's domain, which the middleware hands over in
  // a request header: read it (a dynamic read, so such a page renders per request) and give the
  // browser the table.
  if (!destProps(routing, undefined).dest) return createElement(RoutedBoundary, base, children);
  // every locale on one domain: the page's locale names it, no request read (static-friendly)
  const sole = soleDomain(routing, base.payload.locale);
  return sole
    ? boundary(base, destProps(routing, sole, basePath()).dest, children)
    : createElement(WithDomain, { base, routing, children });
}

const boundary = (base: Base, dest: DestTable | undefined, children?: ReactNode): ReactElement =>
  createElement(RoutedBoundary, dest ? { ...base, dest } : base, children);

/** The boundary with the destinations of the request's domain. */
async function WithDomain({
  base,
  routing,
  children,
}: {
  base: Base;
  routing: RoutingConfig;
  children?: ReactNode;
}): Promise<ReactElement> {
  const domain = (await headers()).get(DOMAIN_HEADER);
  return boundary(base, destProps(routing, domain, basePath()).dest, children);
}
