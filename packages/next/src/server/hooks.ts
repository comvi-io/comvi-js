/**
 * The server build of `useI18n()`, `useLocale()` and `<T>`: what a Server Component that
 * imports them runs. No React context exists in a Server Component, so they read the request's
 * locale and instance from the request cell (`request.ts`), which `getI18n()` fills: the page or
 * layout that renders the component calls `await getI18n({ locale })` first. The types are the
 * root's (one declaration file for both builds).
 *
 * Not hooks: they call no React hook, so an async Server Component may call them too. They read
 * only what a `getI18n()` call of the request loaded: a namespace none loaded throws, in every
 * component (nothing loads during the render). Nothing here reaches the browser: the text is the
 * Server Component's output, and the handover is the server `<I18nProvider>`'s alone.
 */
import { createElement, Fragment, type ReactNode } from "react";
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
    ? `[@comvi/next] this request called getI18n() for "${r.l}" and for "${r.x}", and the server useI18n(), useLocale() and <T> read one locale per request: they cannot tell which one this component shows. A request that uses them calls getI18n() for one locale (a layout's and generateMetadata's calls too). To render text in another locale as well, render it in a Client Component, or in a "use cache" function that calls its own getI18n({ locale }), or read all of the request's text with the t of getI18n() instead of the server hooks`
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

/** The request's instance that holds namespace `ns` (none: the default set). */
const instance = (name: string, ns: string | undefined): I18n => {
  const r = cell(name);
  const key = ns && ns !== "default" ? ns : "";
  let i = r.d.get(key);
  // Else any instance of the request for the default set (each holds it), or one whose
  // namespaces (a list, the `namespaces` option) name it.
  if (!i)
    for (const v of r.d.values())
      if (!key || core(v).o.namespaces?.includes(key)) {
        i = v;
        break;
      }
  if (!i) {
    const c =
      name == "<T>" ? (ns ? `<T ns="${ns}">` : name) : `${name}(${ns ? JSON.stringify(ns) : ""})`;
    throw Error(
      ns
        ? `[@comvi/next] \`${c}\` in a Server Component: no getI18n() call of this request has loaded the namespace "${ns}" before this component: load it in the page or layout that renders it, \`await getI18n({ locale, ns: "${ns}" })\` (a list for several namespaces)`
        : `[@comvi/next] \`${c}\` in a Server Component: no getI18n() call of this request has loaded its catalogs before this component: call \`await getI18n({ locale })\` in the page or layout that renders it`,
    );
  }
  return i;
};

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
