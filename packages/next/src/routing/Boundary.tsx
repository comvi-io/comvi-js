"use client";

import { createElement, type ReactElement } from "react";
import DATA from "@comvi/next/routing-data";
import { I18nProvider as Base, type BoundaryProps } from "../client/I18nProvider";
import { RoutingProvider, type DestTable } from "./context";
import type { RoutingConfig } from "./types";
import type { Table } from "./core";

declare const __DEV__: boolean;

/**
 * What `withComvi()` writes into the app's `.comvi/routing.js` (aliased as
 * `@comvi/next/routing-data`): the routing of `i18n/routing.ts` as data, without `use` (its
 * plugins are functions) and `domains` (the server hands the request's destinations over); no
 * `pathnames` for an empty map; `t`, the map's table (the engine's `browserTable`), which the
 * production browser's routing core (`./core`) reads in place of the map.
 */
export type RoutingData = Omit<RoutingConfig, "use" | "domains"> & {
  t?: Table;
  h?: string;
  p?: 1;
};

/**
 * Development: marks a prefix-only app (`p`, written by `next dev`), whose production browser
 * build takes the prefix-only core: the full core then throws on a mapped routing as that one
 * does (`PREFIX_ONLY` there). Read again on every render, as the module changes with the
 * routing file.
 */
const markPrefixOnly = (): void => {
  (globalThis as Record<symbol, unknown>)[Symbol.for("comvi.next.prefixOnly")] =
    (DATA as RoutingData).p === 1;
};
if (__DEV__ && typeof window !== "undefined") markPrefixOnly();

/** The routing of the generated module, in the shape the browser's routing provider reads. */
const fromData = (data: RoutingData): RoutingConfig => ({
  ...data,
  pathnames: data.pathnames || {},
});

/** The routed boundary's props: the base boundary's, and with domains the request's destinations. */
export interface RoutedBoundaryProps extends BoundaryProps {
  dest?: DestTable;
  /** Development: the hash of the server's routing (`routingHash`), for the staleness check. */
  h?: string;
}

/**
 * INTERNAL: the base boundary under the routing provider, with the routing given (without one,
 * the base boundary alone). The routed boundary below renders it with the generated routing;
 * tests render it with their own.
 */
export function RoutedProvider({
  routing,
  dest,
  ...props
}: RoutedBoundaryProps & { routing?: RoutingConfig }): ReactElement {
  if (!routing) return createElement(Base, props);
  return createElement(RoutingProvider, {
    routing,
    dest,
    locale: props.payload.locale,
    children: createElement(Base, props),
  });
}

/** The routing of the generated module: read once per module instance. */
let routing: RoutingConfig | undefined;
/** Development: the staleness warning is shown once per page load. */
let warnedStale = false;

/**
 * INTERNAL: the browser side of the routed server `<I18nProvider>` (`@comvi/next/navigation`).
 * The routing comes from the module `withComvi()` generated, never from the server's props:
 * an RSC payload carries only the request's data (`dest`, with domains).
 */
export function RoutedBoundary(props: RoutedBoundaryProps): ReactElement {
  if (__DEV__) {
    if (typeof window !== "undefined") markPrefixOnly();
    const generated = (DATA as RoutingData).h;
    if (!warnedStale && props.h !== undefined && generated !== undefined && props.h !== generated) {
      warnedStale = true;
      console.warn(
        "[@comvi/next] The browser's routing (.comvi/routing.js, which withComvi() generates when next dev starts and on every change of the routing file or a file it imports) differs from the routing the server renders with. A routing that reads process.env gets the values withComvi() read: restart next dev after changing them.",
      );
    }
  }
  return createElement(RoutedProvider, {
    ...props,
    routing: (routing ??= fromData(DATA as RoutingData)),
  });
}
