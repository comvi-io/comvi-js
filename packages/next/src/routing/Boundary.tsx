"use client";

import { createElement, type ReactElement } from "react";
import DATA from "@comvi/next/routing-data";
import { I18nProvider as Base, type BoundaryProps } from "../client/I18nProvider";
import { RoutingProvider, type DestTable } from "./context";
import type { RoutingConfig } from "./types";
import type { Table } from "./core";

/**
 * What `withComvi()` writes into the app's `.comvi/routing.js` (aliased as
 * `@comvi/next/routing-data`): the routing of `i18n/routing.ts` as data, without `use` (its
 * plugins are functions) and `domains` (the server hands the request's destinations over); no
 * `pathnames` for an empty map; `t`, the map's table (the engine's `browserTable`), which the
 * production browser's routing core (`./core`) reads in place of the map.
 */
export type RoutingData = Omit<RoutingConfig, "use" | "domains"> & { t?: Table };

/** The routing of the generated module, in the shape the browser's routing provider reads. */
const fromData = (data: RoutingData): RoutingConfig => ({
  ...data,
  pathnames: data.pathnames || {},
});

/** The routed boundary's props: the base boundary's, and with domains the request's destinations. */
export interface RoutedBoundaryProps extends BoundaryProps {
  dest?: DestTable;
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

/**
 * INTERNAL: the browser side of the routed server `<I18nProvider>` (`@comvi/next/navigation`).
 * The routing comes from the module `withComvi()` generated, never from the server's props:
 * an RSC payload carries only the request's data (`dest`, with domains).
 */
export function RoutedBoundary(props: RoutedBoundaryProps): ReactElement {
  return createElement(RoutedProvider, {
    ...props,
    routing: (routing ??= fromData(DATA as RoutingData)),
  });
}
