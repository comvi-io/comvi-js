"use client";

import { createElement, useContext, useState, type ReactElement, type ReactNode } from "react";
import { createI18n, I18nHandover, I18nProvider as Provider, type I18nOptions } from "@comvi/react";
import { useOuterI18n } from "@comvi/react/internal";
import type { Handover } from "@comvi/core/ssr";
import { RoutingProvider } from "../routing/context";
import type { RoutingConfig } from "../routing/types";
import { BrowserOptionsContext } from "./context";

/**
 * The settings of the request's instance the browser instance must share, handed over as
 * data by the server `<I18nProvider>`.
 */
export type ServerSettings = Pick<I18nOptions, "fallbackLocale" | "formats">;

/** INTERNAL: what the server `<I18nProvider>` renders this boundary with. Not exported by the root. */
export interface BoundaryProps {
  /** `handover(i18n)` of the request's instance. */
  payload: Handover;
  settings?: ServerSettings;
  routing?: RoutingConfig;
  loading?: ReactNode;
  suspense?: boolean;
  children?: ReactNode;
}

/**
 * INTERNAL: the browser side of a server `<I18nProvider>`, a client reference it renders with
 * the request's payload. Order: data → instance → gate → content. Decided once, at mount:
 *
 * - no provider above, or one that renders ANOTHER locale: creates the browser instance from
 *   `{ ...browserOptions, ...settings, ...payload }` (the options of an `<I18nClientOptions>`
 *   above; the server's settings and payload win) and provides it — an instance of its own,
 *   isolated from the ancestor's;
 * - a provider above that renders THIS locale: creates nothing and hands its catalogs into
 *   that instance (`<I18nHandover>`), so it shares the ancestor's options; its own `loading`
 *   and `suspense` do nothing (its catalogs come with it, nothing is loading for them).
 *
 * A later payload of the same mount (`router.refresh()`, a layout rendered again, another
 * locale) reaches the instance through `<I18nHandover>`: its subtree renders with it at once
 * (a slot that failed renders the server's fallback), nothing remounts.
 */
export function I18nProvider({
  payload,
  settings,
  routing,
  loading,
  suspense,
  children,
}: BoundaryProps): ReactElement {
  const outer = useOuterI18n();
  const browser = useContext(BrowserOptionsContext);
  const [own] = useState(() =>
    outer && outer[1] === payload.locale
      ? null
      : createI18n({ ...browser, ...settings, ...payload }),
  );
  const handed = createElement(
    I18nHandover,
    { catalogs: payload.catalogs, locale: payload.locale },
    children,
  );
  const tree = own ? createElement(Provider, { i18n: own, loading, suspense }, handed) : handed;
  return routing
    ? createElement(RoutingProvider, { routing, locale: payload.locale, children: tree })
    : tree;
}
