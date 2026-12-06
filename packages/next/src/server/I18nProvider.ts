import { createElement, type ReactElement, type ReactNode } from "react";
import { handover } from "@comvi/core/ssr";
import { core } from "@comvi/core/internal";
import { I18nProvider as Boundary, type ServerSettings } from "../client/I18nProvider";
import type { ServerInstance } from "./getI18n";

declare const __DEV__: boolean;

/**
 * What the browser instance must share with the request's instance, handed over as data:
 * `fallbackLocale` and `formats`. Nothing else crosses: not the loader, credentials,
 * `onError`, `missing`, `plugins`, `namespaces` (the server's pins), `now`; the locale, the
 * time zone, the clock and the catalogs travel in the payload (`handover()`).
 */
export const settings = (i18n: ServerInstance): ServerSettings => {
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
 * It holds no routing: an app with locale routing renders the one of `@comvi/next/navigation`.
 *
 * @example
 * ```tsx
 * const { i18n } = await getI18n({ locale });
 * <I18nProvider i18n={i18n}>{children}</I18nProvider>
 * ```
 */
export function I18nProvider(props: ServerI18nProviderProps): ReactElement {
  const { i18n, children } = props;
  if (__DEV__) checkProps(props, false);
  return createElement(Boundary, { payload: handover(i18n), settings: settings(i18n) }, children);
}

/**
 * Development: the props this build of the provider does not take. `routed` is the
 * `@comvi/next/navigation` provider's call, which takes `routing`; the root's does not.
 */
export function checkProps(props: object, routed: boolean): void {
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
  if (!routed && (props as { routing?: unknown }).routing !== undefined)
    throw new TypeError(
      '[@comvi/next] COMVI_ROUTED_PROVIDER: the <I18nProvider> of @comvi/next takes no `routing`. With locale routing, import the provider (and <Link>, the navigation hooks) from @comvi/next/navigation: `import { I18nProvider } from "@comvi/next/navigation"`',
    );
}
