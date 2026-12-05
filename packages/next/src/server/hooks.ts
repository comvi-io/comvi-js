/**
 * The server build of `useI18n()`, `useLocale()` and `<T>`: what a Server Component that
 * imports them runs. No React context exists in a Server Component, so they read the request's
 * locale and instance from the request cell (`request.ts`), which `getI18n()` fills: the page or
 * layout that renders the component calls `await getI18n({ locale })` first. The types are the
 * root's (one declaration file for both builds).
 *
 * Not hooks: they call no React hook while the namespace is loaded (an async Server Component
 * may call them after `getI18n()`); a namespace the request has not loaded yet is loaded
 * through React's `use()` (a non-async component only) and renders when it lands. Nothing
 * here reaches the browser: the text is the Server Component's output, and the handover is the
 * server `<I18nProvider>`'s alone.
 */
import { createElement, Fragment, use, type ReactNode } from "react";
import type { I18n } from "@comvi/core";
import { components, core, N } from "@comvi/core/internal";
import type {
  T as ClientT,
  TagComponent,
  useI18n as ClientUseI18n,
  useLocale as ClientUseLocale,
} from "@comvi/react";
import { request, type RequestI18n } from "./request";

/** Rich parts → one React node (a Fragment), as `@comvi/react` joins them. */
const node = (r: any): any => (r.map ? createElement(Fragment, null, ...r) : r);

const none = (name: string): never => {
  throw Error(
    `[@comvi/next] \`${name}\` in a Server Component reads the locale of this request's getI18n() call, and none has run before this component: call \`await getI18n({ locale })\` in the page or layout that renders it (a page and its layout render independently), or add "use client" at the top of this file. In a "use cache" function, call it in that function: it has a scope of its own`,
  );
};

/** The error of a request whose `getI18n()` calls named two locales, or two helpers. */
const two = (r: RequestI18n): string =>
  r.x
    ? `[@comvi/next] this request called getI18n() for "${r.l}" and for "${r.x}", and the server useI18n(), useLocale() and <T> read one locale per request: they cannot tell which one this component shows. In a request that renders two locales, read each with the t of its own getI18n() call, or render the hooks in a "use client" component under its provider`
    : `[@comvi/next] this request called the getI18n() of two createGetI18n() helpers, and the server useI18n(), useLocale() and <T> read one: they cannot tell which one this component uses. Call one helper's getI18n() in a request that uses them, or read with the t of each getI18n() call`;

/** The request's cell, read by a server hook: filled, and by one locale. */
const cell = (name: string): RequestI18n => {
  const r = request();
  if (r.l === undefined) none(name);
  if (r.x !== undefined) throw Error(two(r));
  // A later getI18n() of another locale or helper throws this from now on.
  r.u = two;
  return r;
};

/** The request's instance for namespace `ns` (`""`: the default set), loaded. */
const instance = (name: string, ns: string | undefined): I18n => {
  const r = cell(name);
  const key = ns && ns !== "default" ? ns : "";
  let i = r.d.get(key);
  // Any instance of the request that holds the namespace (each one has the default set).
  if (!i)
    for (const [k, v] of r.d)
      if (!key || k.split("\0").includes(key)) {
        i = v;
        break;
      }
  if (!i) {
    // A namespace the request has not loaded: loaded now, through the request's cache (the
    // promise is the same on every call, so `use()` resumes this render when it lands).
    try {
      i = use(r.g!(r.l!, key));
    } catch (e) {
      // React's `use()` outside a synchronous render: an async Server Component.
      // The text is React's: the Next apps of `scripts/test-apps-smoke` pin it.
      if (e instanceof TypeError && /null|undefined/.test(e.message)) {
        const q = ns === undefined ? "" : JSON.stringify(ns);
        throw Error(
          `[@comvi/next] \`${name}\`${q && `(${q})`} in an async Server Component: this namespace is not loaded yet, and an async component cannot wait for it here. Load it before: \`await getI18n({ locale${q && `, ns: ${q}`} })\` (use its t), or call ${name} in a component that is not async`,
        );
      }
      throw e;
    }
    r.d.set(key, i);
  }
  return i;
};

const setLocale = (): never => {
  throw Error(
    "[@comvi/next] setLocale() in a Server Component: the locale is the URL's. Navigate to switch it (<Link locale>, useLocalizedRouter() in a Client Component)",
  );
};

/** `<T>` on the server: reads the request's instance of its `ns`, loading it if needed. */
const read = (
  q: { i18nKey: string; ns?: string; components?: Record<string, TagComponent> } & Record<
    string,
    unknown
  >,
) => {
  const p = components(q, createElement);
  const x = core(instance("<T>", p.ns));
  return node(x.tr(x.s(), p.i18nKey, p as never, p.ns, node));
};

export const T = ((p: never) => read(p)) as typeof ClientT;

/** Bound `<T>` per namespace, as in the browser: one component per namespace. */
const Ts = N<(props: object) => ReactNode>();

export const useI18n = ((ns?: string) => {
  const i = instance("useI18n", ns);
  const x = core(i);
  const s = x.s();
  const n = ns || "default";
  // The flags read what the browser's would after the handover: nothing loads after a server
  // render, so `isFetching` and `isLoading` are `false` and `isReady` tells whether a catalog of
  // the namespace is usable (false: it failed and the fallback, or the key, renders).
  const a = [n, ...((ns === undefined && x.o.namespaces) || [])];
  return {
    locale: s.locale,
    dir: s.dir,
    isReady: a.every((m) => x.r(s, m)),
    isLoading: false,
    isFetching: false,
    setLocale,
    i18n: i,
    t: (k: string, p?: Record<string, unknown>) => node(x.tr(s, k, p as never, n, node)),
    T: (Ts[n] ||= (q) => read({ ...q, ns: n } as never)),
  };
}) as unknown as typeof ClientUseI18n;

export const useLocale: typeof ClientUseLocale = () => cell("useLocale").l!;
