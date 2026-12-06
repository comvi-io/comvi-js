"use client";

import { createElement, type ReactElement } from "react";
import DATA from "@comvi/next/routing-data";
import { I18nProvider as Base, type BoundaryProps } from "../client/I18nProvider";
import { RoutingProvider, type DestTable } from "./context";
import type { RoutingConfig } from "./types";

/**
 * What `withComvi()` writes into the app's `.comvi/routing.js` (aliased as
 * `@comvi/next/routing-data`): the routing of `i18n/routing.ts` as data, without `use` (its
 * plugins are functions) and `domains` (the server hands the request's destinations over), its
 * map as `c.m` with the ranked pattern indices `c.o` (`clientTable`).
 */
export type RoutingData = Omit<RoutingConfig, "pathnames" | "use" | "domains"> & {
  c?: { m: NonNullable<RoutingConfig["pathnames"]>; o: Record<string, number[]> };
};

/** The routing of the generated module, in the shape the browser's routing provider reads. */
const fromData = ({ c, ...rest }: RoutingData): RoutingConfig => ({
  ...rest,
  pathnames: c ? c.m : {},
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
