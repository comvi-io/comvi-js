/**
 * The server build of `useI18n()`, `useLocale()` and `<T>`: what a Server Component that
 * imports them runs. No React context exists in a Server Component, so they read the request's
 * locale and instance from the request cell (`request.ts`), which only
 * `getI18n.bindServerHooks({ locale })` fills: the page or layout that renders the component calls
 * it first; a plain `getI18n()` call never does. The types are the
 * root's (one declaration file for both builds).
 *
 * Not hooks: they call no React hook, so an async Server Component may call them too. They read
 * only what a binding of the request loaded: a namespace none loaded throws, in every
 * component (nothing loads during the render). Nothing here reaches the browser: the text is the
 * Server Component's output, and the handover is the server `<I18nProvider>`'s alone.
 */
import { createElement, Fragment, type ReactNode } from "react";
import type { I18n } from "@comvi/core";
import { components, core, N, type Core } from "@comvi/core/internal";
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
    `[@comvi/next] \`${name}\` in a Server Component renders the locale bound by getI18n.bindServerHooks({ locale }), and nothing has bound one before this component: call \`await getI18n.bindServerHooks({ locale })\` in the page or layout that renders it (each page and layout renders on its own: a client navigation renders the page without its layout), or add "use client" at the top of this file. In a "use cache" function, bind in that function: it has a scope of its own`,
  );
};

/** The request's binding, read by a server hook: bound, once, and not switched since. */
const cell = (name: string): RequestI18n => check(request(), name);

/**
 * The binding is still the one a read began with: checked on every read and on every call of a
 * translator kept from one (`t`, the bound `T`), since a conflicting binding or a `setLocale()`
 * on the shared instance may come between.
 */
const check = (r: RequestI18n, name: string): RequestI18n => {
  if (r.x !== undefined)
    throw Error(
      r.x
        ? `[@comvi/next] getI18n.bindServerHooks({ locale: "${r.x}" }) in a request bound to "${r.l}": the server useI18n(), useLocale() and <T> render one locale. Bind the URL's locale only (the [locale] param), in this page or layout; read another locale with the t of a plain getI18n({ locale }) call, which does not feed the hooks`
        : `[@comvi/next] getI18n.bindServerHooks() of a second createGetI18n() helper: the server useI18n(), useLocale() and <T> read one helper's catalogs. Bind with one helper; read with the other's t`,
    );
  if (r.l === undefined) none(name);
  for (const v of r.d.values())
    if (v.locale !== r.l)
      throw Error(
        `[@comvi/next] the bound i18n instance of this request was switched to "${v.locale}" with setLocale(), and the server useI18n(), useLocale() and <T> render the bound locale, "${r.l}": the locale is the URL's. Navigate to switch it, or read another locale with the t of getI18n({ locale })`,
      );
  return r;
};

/** The instance of the request's binding calls that loaded namespace `m`, if any. */
const find = (r: RequestI18n, m: string): I18n | undefined => {
  for (const v of r.d.values()) if (core(v).o.namespaces?.includes(m)) return v;
};

/**
 * The instance that holds namespace `m`, for the read `call` (`useI18n("shop")`, `<T ns="shop">`):
 * only what a binding of the request (`getI18n.bindServerHooks()`) loaded; any other namespace
 * throws.
 */
const holder = (r: RequestI18n, call: string, m: string): I18n => {
  const i = find(r, m);
  if (i) return i;
  throw Error(
    r.d.size
      ? `[@comvi/next] \`${call}\` in a Server Component: no binding call of this request has loaded the namespace "${m}" before this component: load it where the page or layout binds, \`await getI18n.bindServerHooks({ locale, ns: ["default", "${m}"] })\``
      : `[@comvi/next] \`${call}\` in a Server Component: the binding call of this request has not loaded its catalogs before this component: the binding belongs in this page or layout, awaited before it renders the component: \`await getI18n.bindServerHooks({ locale })\``,
  );
};

/**
 * A reader (`t`, `has`) against the instance that holds the namespace the call reads (a per-call
 * `ns` too).
 */
const via =
  <R>(
    r: RequestI18n,
    call: string,
    n: string,
    f: (x: Core, k: string, p?: Record<string, unknown>) => R,
  ) =>
  (k: string, p?: Record<string, unknown>): R => {
    // A reader kept past its render reads that render's binding: in another render, it throws.
    if (request() !== r)
      throw Error(
        "[@comvi/next] a t, has or <T> of the server useI18n() kept from another render: read with useI18n() in the render that uses it",
      );
    // The per-call `ns` is the params' own property, as the core reads it: read once, so the
    // instance chosen and the namespace read are the same.
    let m: unknown;
    if (p && Object.prototype.hasOwnProperty.call(p, "ns")) m = (p = { ...p }).ns;
    return f(core(holder(check(r, call), call, (m as string | undefined) || n)), k, p);
  };

/** `t` against the instance that holds the namespace the call reads (a per-call `ns` too). */
const tr = (r: RequestI18n, call: string, n: string) =>
  via(r, call, n, (x, k, p): any => node(x.tr(x.s(), k, p as never, n, node)));

/** The server `setLocale()`: throws synchronously (no promise), the locale is the URL's. */
const setLocale = (): never => {
  throw Error(
    "[@comvi/next] setLocale() in a Server Component: the locale is the URL's. Navigate to switch it (<Link locale>, useLocalizedRouter() in a Client Component)",
  );
};

/** `<T>` on the server: reads the request's instance of its `ns`. */
const read = (
  q: { i18nKey: string; ns?: string; components?: Record<string, TagComponent> } & Record<
    string,
    unknown
  >,
) => {
  const p = components(q, createElement);
  return tr(cell("<T>"), p.ns ? `<T ns="${p.ns}">` : "<T>", p.ns || "default")(p.i18nKey, p);
};

export const T = ((p: never) => read(p)) as typeof ClientT;

/** Bound `<T>` per namespace, as in the browser: one component per namespace. */
const Ts = N<(props: object) => ReactNode>();

export const useI18n = ((ns?: string) => {
  const r = cell("useI18n");
  const call = `useI18n(${ns ? JSON.stringify(ns) : ""})`;
  const n = ns || "default";
  const i = holder(r, call, n);
  const s = core(i).s();
  // The flags read what the browser's would after the handover: nothing loads after a server
  // render, so `isFetching` and `isLoading` are `false`, and `isReady` tells whether a catalog of
  // each namespace is usable (false: it failed and no fallback catalog is in), `isFallback`
  // whether one renders a fallback locale's catalog alone. With no `ns`:
  // `default` and the helper's `namespaces`, as in the browser.
  const a = [n, ...((ns === undefined && r.n) || [])];
  return {
    locale: s.locale,
    dir: s.dir,
    isReady: a.every((m) => {
      const x = core(holder(r, call, m));
      return x.r(x.s(), m);
    }),
    isLoading: false,
    isFetching: false,
    isFallback: a.some((m) => {
      const x = core(holder(r, call, m));
      return x.r(x.s(), m) > 1;
    }),
    setLocale,
    has: via(r, call, n, (x, k, p) => x.has(x.s(), n)(k, p)),
    i18n: i,
    t: tr(r, call, n),
    T: (Ts[n] ||= (q) => read({ ...q, ns: n } as never)),
  };
}) as unknown as typeof ClientUseI18n;

export const useLocale: typeof ClientUseLocale = () => cell("useLocale").l!;
