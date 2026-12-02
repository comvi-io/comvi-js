// Bare, as Next documents it (this module is in the `react-server` build only).
import { headers } from "next/headers";
import { createElement, Fragment, Suspense, type ReactElement, type ReactNode } from "react";
import { handover } from "@comvi/core/ssr";
import { core } from "@comvi/core/internal";
import { I18nProvider as Boundary, type ServerSettings } from "../client/I18nProvider";
import { MapCookieRule } from "../client/MapCookieRule";
import type { RoutingConfig } from "../routing/types";
import type { ServerInstance } from "./getI18n";
import { destProps, soleDomain } from "./destProps";
import { basePath, DOMAIN_HEADER } from "../routing/headers";

declare const __DEV__: boolean;

/**
 * What the browser instance must share with the request's instance, handed over as data:
 * `fallbackLocale` and `formats`. Nothing else crosses: not the loader, credentials,
 * `onError`, `missing`, `plugins`, `namespaces` (the server's pins), `now`; the locale, the
 * time zone, the clock and the catalogs travel in the payload (`handover()`).
 */
const settings = (i18n: ServerInstance): ServerSettings => {
  const { fallbackLocale, formats } = core(i18n).o;
  return {
    ...(fallbackLocale !== undefined && { fallbackLocale }),
    ...(formats !== undefined && { formats }),
  };
};

/**
 * The server provider's props. No `loading` or `suspense`: the payload renders at once, so there
 * is no first paint to gate; a lazy namespace shows its own placeholder through
 * `useI18n(ns).isLoading`.
 */
export interface ServerI18nProviderProps {
  /** The request's instance: `getI18n({ locale, ns? })`'s `i18n`. It stays on the server. */
  i18n: ServerInstance;
  /** The routing of `defineRouting()`, for `<Link>` and the navigation hooks. */
  routing?: RoutingConfig;
  children?: ReactNode;
}

/**
 * The provider of a server boundary (a layout, a page): the browser's provider with this
 * request's payload, `handover(i18n)`, and its shared settings. Only data crosses to the
 * browser; the browser instance's own options come from an `<I18nClientOptions>` above. A
 * nested provider of the same locale hands its catalogs to the ancestor's instance; one of
 * another locale gets an instance of its own. A later render of the same boundary
 * (`router.refresh()`) hands a new payload over; nothing remounts.
 *
 * @example
 * ```tsx
 * const { i18n } = await getI18n({ locale });
 * <I18nProvider i18n={i18n} routing={routing}>{children}</I18nProvider>
 * ```
 */
export function I18nProvider(props: ServerI18nProviderProps): ReactElement {
  const { i18n, routing, children } = props;
  if (__DEV__) {
    // The 0.7 `client` prop (an app's own client provider) is removed, not aliased.
    if ((props as { client?: unknown }).client !== undefined)
      throw new TypeError(
        '[@comvi/next] <I18nProvider client> is removed: give the browser instance\'s options to <I18nClientOptions> in a "use client" module, rendered above the outermost <I18nProvider> (in the root layout)',
      );
    // `loading` / `suspense` gated a client render's first paint; this provider's never waits.
    for (const k of ["loading", "suspense"] as const)
      if ((props as { [P in typeof k]?: unknown })[k] !== undefined)
        throw new TypeError(
          `[@comvi/next] <I18nProvider ${k}> is removed: the server provider renders its payload at once, so there is no first paint to gate. A lazy namespace shows its own placeholder: \`const { isLoading } = useI18n(ns)\``,
        );
  }
  const base = { payload: handover(i18n), settings: settings(i18n) };
  if (routing === undefined) return createElement(Boundary, base, children);
  // With a map the browser needs the core's cookie rule (and the matcher): a client reference
  // of its own, so an app without `pathnames` loads none of it. It reads `usePathname()`, a
  // dynamic hole under Cache Components on a page without `generateStaticParams`: inside its
  // own `<Suspense>` (it renders nothing, so no fallback) the prerender of such a page passes.
  if (routing.pathnames && Object.keys(routing.pathnames).length)
    return createElement(
      Fragment,
      null,
      createElement(Suspense, null, createElement(MapCookieRule)),
      withRouting(base, routing, children),
    );
  return withRouting(base, routing, children);
}

/** The boundary with the routing as data, and with domains the request's destinations. */
function withRouting(
  base: { payload: ReturnType<typeof handover>; settings: ServerSettings },
  routing: RoutingConfig,
  children?: ReactNode,
): ReactElement {
  // The routing as data (its `use` holds functions); with domains the links depend on
  // the request's domain, which the middleware hands over in a request header: read it (a
  // dynamic read, so such a page renders per request) and give the browser the table.
  const data = destProps(routing, undefined);
  if (!data.dest) return createElement(Boundary, { ...base, ...data }, children);
  // every locale on one domain: the page's locale names it, no request read (static-friendly)
  const sole = soleDomain(routing, base.payload.locale);
  return sole
    ? createElement(Boundary, { ...base, ...destProps(routing, sole, basePath()) }, children)
    : createElement(WithDomain, { base, routing, children });
}

/** The boundary with the destinations of the request's domain. */
async function WithDomain({
  base,
  routing,
  children,
}: {
  base: { payload: ReturnType<typeof handover>; settings: ServerSettings };
  routing: RoutingConfig;
  children?: ReactNode;
}): Promise<ReactElement> {
  const domain = (await headers()).get(DOMAIN_HEADER);
  return createElement(Boundary, { ...base, ...destProps(routing, domain, basePath()) }, children);
}
