"use client";

import { createElement, useContext, useState, type ReactElement, type ReactNode } from "react";
import {
  createI18n,
  I18nHandover,
  I18nProvider as Provider,
  type I18n,
  type I18nOptions,
  type Plugin,
} from "@comvi/react";
import { reporter, VER } from "@comvi/core/internal";
import { useCommit, useOuterI18n } from "@comvi/react/internal";
import type { Handover } from "@comvi/core/ssr";
import { BrowserOptionsContext } from "./context";
// Every report (the core's too) names the package the app installed: set by the modules a
// Next.js app runs (the client provider and options, the server helper), never by the root,
// whose re-exports a middleware bundles.
reporter("@comvi/next", "@comvi/react");

declare const __DEV__: boolean;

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
  children?: ReactNode;
}

/** Development: each Next-specific warning is shown once per page load. */
let warnedDetect = false;
let warnedSwitch = false;

/**
 * A provider of the locale the provider above renders: its catalogs go into that instance, and
 * its `null` slot keeps a catalog the instance holds (rule 9) whatever provider is above.
 */
const Joined = ({ payload, children }: BoundaryProps): ReactElement =>
  createElement(I18nHandover, { catalogs: payload.catalogs, k: 1 } as never, children);

/**
 * Sets the plugins of an owned instance up in its layout effect. Rendered as the provider's
 * FIRST child: React runs layout effects child-first and siblings in order, so this one runs
 * before every layout and passive effect of the components below the provider (a child that
 * switches the locale on mount is heard by `persist()`).
 */
const Setup = ({ own, use }: { own: I18n; use: readonly Plugin[] }): null => {
  useCommit(() => {
    const downs: (void | (() => void))[] = [];
    const off = () => {
      for (const d of downs.reverse())
        try {
          // Only a function: an async `setup` (JS or a cast) left a promise here.
          if (typeof d == "function") d();
        } catch (e) {
          setTimeout(() => {
            throw e;
          });
        }
    };
    try {
      for (const p of use)
        // The locale is the URL's: Next detects it in middleware, not in the browser. The
        // built-in detector is told by its mark, not its name: a plugin of the app named
        // "detect" is set up, the detector renamed is not.
        if (!(p as Plugin & { [VER]?: 1 })[VER]) {
          downs.push(p.setup(own));
          // Development only: a promise is no teardown (cleanup would skip it silently). A
          // function with a `then` (a callable mock) is a teardown.
          if (__DEV__) {
            const d = downs[downs.length - 1] as unknown;
            // `in`, so a `then` getter is not run here
            if (typeof d == "object" && d && "then" in d) {
              // Observed, so a rejection later is not a second, unhandled error after this one;
              // through a fresh promise of its own (its getter read once, its own `catch` never
              // used), so a `then` that is no function or that throws cannot hide the error below.
              new Promise((r) => r(d)).catch(() => {});
              throw TypeError(
                `[${reporter()}] plugin "${p.name}": setup() returned a promise; it must return the teardown function (or nothing) synchronously`,
              );
            }
          }
        } else if (__DEV__ && !warnedDetect) {
          warnedDetect = true;
          console.warn(
            "[@comvi/next] detect() is not set up in Next.js: the locale is the URL's, detected in middleware (`createMiddleware({ ...routing, localeDetection })`). persist() and devtools() work as usual.",
          );
        }
    } catch (e) {
      // What the earlier plugins set up is torn down before the throw.
      off();
      throw e;
    }
    return off;
  }, [own]);
  return null;
};

/**
 * A provider with an instance of its own: created in render from data only (no plugin, no
 * pinned namespace, so a render React discards starts nothing), its plugins set up in the
 * commit by `Setup`, before any effect below (a descendant's load, a child's switch), and torn
 * down when React disconnects the effect (Strict Mode and `<Activity>` set them up again).
 * Plugins are the OUTERMOST provider's: a nested one isolated on another locale (a preview)
 * gets none, so its `persist()` never writes the app's cookie. The instance is never
 * destroyed: once unmounted, nothing references it.
 */
const Owner = ({ payload, settings, children }: BoundaryProps): ReactElement => {
  // Exactly these four (rule 11): anything else an `<I18nClientOptions>` got is not forwarded.
  const { onError, missing, loader, plugins } = useContext(BrowserOptionsContext) || {};
  const top = !useOuterI18n();
  const [[own, use]] = useState(() => {
    const i = createI18n({ onError, missing, loader, ...settings, ...payload, namespaces: [] });
    if (__DEV__) {
      const set = i.setLocale;
      i.setLocale = (l) => {
        if (!warnedSwitch) {
          warnedSwitch = true;
          console.warn(
            "[@comvi/next] setLocale() on a Next.js instance: in Next.js the locale is the URL's, switched by navigation (<Link locale>, useLocalizedRouter()). It switches this instance only; a nested <I18nProvider> of the old locale gets an instance of its own.",
          );
        }
        return set(l);
      };
    }
    return [i, (top && plugins) || []] as const;
  });
  return createElement(
    Provider,
    { i18n: own },
    createElement(Setup, { own, use }),
    createElement(I18nHandover, { catalogs: payload.catalogs, locale: payload.locale }, children),
  );
};

/**
 * INTERNAL: the browser side of a server `<I18nProvider>`, a client reference it renders with
 * the request's payload. Decided on EVERY render: with a provider above that renders this
 * locale now, it JOINS that instance (hands its catalogs in, never a locale); otherwise it owns
 * an instance, isolated, created from `{ onError, missing, loader }` of an `<I18nClientOptions>`
 * above with the server's settings and payload. The two are different components, so a change
 * of mode remounts the subtree; the routed boundary (`routing/Boundary`) keeps its
 * `RoutingProvider` outside it. A later payload of the same mode (`router.refresh()`, a
 * whole-app switch) reaches the instance through `<I18nHandover>`: nothing remounts. It holds
 * no routing: an app without locale routing loads none of it.
 */
export function I18nProvider(props: BoundaryProps): ReactElement {
  const outer = useOuterI18n();
  return createElement(outer && outer[1] === props.payload.locale ? Joined : Owner, props);
}
