// The guard of the server helper, here and not in the root's barrel: a guard there made the
// barrel side-effectful (in `sideEffects`), and Turbopack then put every module it re-exports,
// this one and `next/headers` included, into a Next 16 `proxy.ts` that imports only
// `defineRouting`. This module is side-effect-free like the rest: a bundler drops it where
// `createGetI18n` is not used and keeps this import, external, where it is.
import "server-only";
import { cache, createElement, Fragment } from "react";
// Bare, as Next documents them: Next resolves the bare names to its
// server-layer modules in Route Handlers and metadata routes (`sitemap.ts`, `robots.ts`,
// `opengraph-image`); `next/navigation.js` bypasses that alias and fails `next build` there under
// Turbopack. The `react-server` build only: plain Node never loads this module.
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createI18n, type I18n, type I18nOptions, type NsArg } from "@comvi/core";
import {
  core,
  reporter,
  type BareCall,
  type NotDeclared,
  type U2I,
  type NsName,
  type NsOf,
} from "@comvi/core/internal";
import type { UseI18n } from "@comvi/react";
import { bind } from "./request";

// Every report (the core's too) names the package the app installed: set by the modules a
// Next.js app runs (the client provider and options, the server helper), never by the root,
// whose re-exports a middleware bundles.
reporter("@comvi/next");

/** Set by the middleware on the requests it handles (`createMiddleware`). */
const LOCALE_HEADER = "x-comvi-locale";

/** Rich parts → one React node (a Fragment), as `@comvi/react` joins them. */
const node = (r: any): any => (r.map ? createElement(Fragment, null, ...r) : r);

/**
 * What the server and every request share: plain configuration, never request state. Spread
 * the routing in (`{ ...routing, ... }`): `locales` and `defaultLocale` are what a request's
 * locale is matched against.
 */
export interface NextI18nOptions extends Omit<
  I18nOptions,
  "locale" | "catalogs" | "serverNow" | "plugins" | "timeZone" | "now"
> {
  /** The supported locales; any other one is `notFound()`. */
  locales: readonly string[];
  /** The locale of a request that names none (no `locale`, no middleware header). */
  defaultLocale: string;
  /**
   * Required: the server and the browser format dates in this zone, so the hydration
   * renders what the server rendered.
   */
  timeZone: string;
}

/**
 * The options of `getI18n()`. `NS` is the namespace `t` is bound to: with generated catalogs, a
 * declared one, and `ns` is required unless it is `default` — so `GetI18nOptions<"shop">` names
 * `shop` in every value of it, and `{ locale: "en" } satisfies GetI18nOptions<"shop">` errs. Where
 * the catalogs declare no `default`, `ns` is required in `GetI18nOptions` too.
 */
export type GetI18nOptions<NS extends string = "default"> = {
  /**
   * The request's locale, typically the `[locale]` route param. Matched against `locales`
   * first: any other is `notFound()`. Given, no request API is read, so a static page stays
   * static and the result does not depend on a layout having run first. Absent: the
   * middleware's `x-comvi-locale` header (a dynamic read), else `defaultLocale`.
   */
  locale?: string;
} & ([NsOf] extends [never]
  ? {
      /**
       * The namespaces this render needs, loaded before the call resolves (with the `namespaces`
       * option's). `t` is bound to the first one (default: `default`).
       */
      ns?: NS | readonly [NS, ...string[]];
    }
  : [NS] extends ["default"]
    ? "default" extends NsOf
      ? {
          /**
           * The namespaces this render needs, loaded before the call resolves (with the
           * `namespaces` option's). `t` is bound to the first one (default: `default`). Each
           * name must be a declared namespace.
           */
          ns?: NsArg<NS> | readonly [NsArg<NS>, ...NsArg<string>[]];
        }
      : {
          /**
           * The namespaces this render needs, loaded before the call resolves (with the
           * `namespaces` option's). `t` is bound to the first one. Required: the generated
           * catalogs declare no `default`.
           */
          ns: NsArg<string> | readonly [NsArg<string>, ...NsArg<string>[]];
        }
    : [U2I<NS>] extends [never]
      ? {
          /**
           * A union `NS` (`getI18n<"shop" | "admin">`) names the namespaces of a list, whose first
           * name `t` is bound to: one name would not be the union.
           */
          ns:
            | readonly [NsArg<NS>, ...NsArg<string>[]]
            | { "a union type argument takes an ns list of those namespaces": never };
        }
      : {
          /**
           * The namespaces this render needs, loaded before the call resolves (with the
           * `namespaces` option's). `t` is bound to the first one, `NS`. Each name must be a
           * declared namespace.
           */
          ns: NsArg<NS> | readonly [NsArg<NS>, ...NsArg<string>[]];
        });

declare const SERVER: unique symbol;

/**
 * The request's instance, `getI18n()`'s `i18n`: an `I18n` that only the server holds. The
 * server `<I18nProvider>` takes this type, so a provider given an instance a Client Component
 * created resolves to `@comvi/react`'s `{ i18n }` provider, which takes no `routing`.
 */
export type ServerInstance = I18n & { readonly [SERVER]: true };

/** What `getI18n()` gives a Server Component, Route Handler or Server Action. */
export interface ServerI18n<NS extends string = "default"> {
  /**
   * `t()` bound to the first `ns` (the `default` namespace without one); a rich message returns
   * one React node.
   */
  t: UseI18n<NS>["t"];
  locale: string;
  dir: "ltr" | "rtl";
  /** This request's instance, for the server `<I18nProvider>` and the formatters. */
  i18n: ServerInstance;
}

/**
 * `getI18n(options?)`. With no `ns`, `t` reads `default`: a type error where the generated
 * catalogs declare no `default` (`this`, TS2684, names what to pass). With `ns`, `NS` is inferred
 * from it and the type argument is the first name's own (a declared namespace), so it cannot
 * promise another namespace than the one `t` reads; a namespace that may be `undefined` is refused
 * (pass a defined name, or none and `t(key, { ns })`). One signature, not overloads: a misspelt
 * `ns` reports one diagnostic naming the declared namespaces, not "No overload matches this call".
 * `options` is required while `NS` is a named namespace: inferred from the optional form alone,
 * the required one behind a deferred index.
 */
export interface GetI18n {
  <NS extends NsArg<string> | "default" | undefined | NotDeclared = "default">(
    this: 0 extends 1 & NS
      ? unknown // `ns` of type `any`: a namespace was passed
      : [NS] extends ["default"] | [undefined]
        ? BareCall<'no default namespace: call getI18n({ ns: "<namespace>" })'>
        : unknown,
    ...options: [NsOf] extends [never]
      ? [options?: GetI18nOptions<ServerNs<NS>>]
      : [NS] extends ["default"] | [undefined]
        ? [options?: GetI18nOptions<ServerNs<NS>>]
        : [NotDeclared] extends [NS]
          ? // `ns` is no declared name: the message lists the declared ones.
            [options: { locale?: string; ns: NsArg<string> | readonly NsArg<string>[] }]
          : [options: [GetI18nOptions<ServerNs<NS>>][NS extends unknown ? 0 : never]]
  ): Promise<ServerI18n<ServerNs<NS>>>;
  /**
   * `getI18n()` that also binds: this call's locale is the one the server `useI18n()`,
   * `useLocale()` and `<T>` render in this request, and its namespaces are the only ones they
   * read. `locale` is required: the route's `[locale]` param. Call it in the page or layout
   * component itself, before it returns its elements; never in `generateMetadata`, a shared
   * component or a slot that renders another locale (nothing checks a binding against the URL).
   * Another binding of the same locale and helper adds its namespaces; one of another locale or
   * another helper in the same render rejects, and every server hook read after it throws.
   * Plain `getI18n()` calls never register a locale or a namespace for those hooks.
   */
  bindServerHooks<NS extends NsArg<string> | "default" | undefined | NotDeclared = "default">(
    this: 0 extends 1 & NS
      ? unknown
      : [NS] extends ["default"] | [undefined]
        ? BareCall<'no default namespace: call getI18n.bindServerHooks({ locale, ns: "<namespace>" })'>
        : unknown,
    options: [NsOf] extends [never]
      ? GetI18nOptions<ServerNs<NS>> & { locale: string }
      : [NS] extends ["default"] | [undefined]
        ? GetI18nOptions<ServerNs<NS>> & { locale: string }
        : [NotDeclared] extends [NS]
          ? { locale: string; ns: NsArg<string> | readonly NsArg<string>[] }
          : [GetI18nOptions<ServerNs<NS>> & { locale: string }][NS extends unknown ? 0 : never],
  ): Promise<ServerI18n<ServerNs<NS>>>;
}

/** The namespace `t` reads: `default` for no `ns` or `ns: undefined`, else the name. */
type ServerNs<NS> = [NS] extends [undefined] ? "default" : Exclude<NS, undefined | NotDeclared>;

/**
 * The server helper of an app: call it once, in a server-only module, and export what it
 * returns.
 *
 * Every call of the returned `getI18n` within one render and one locale, with the same set
 * of namespaces, gets the same instance (React `cache()`); no instance is shared between
 * requests. Instances of one render share one load per (locale, namespace): a pair loads
 * once, and a pair that failed stays failed for the rest of the render (`null` in its
 * `handover()`, the fallback rendered). In a Route Handler and a Server Action, which run
 * outside React's render, every call creates its own instance and loads its catalogs again:
 * call it once per request and pass its result along. Loading, fallback and failure are the
 * core's own.
 *
 * @example
 * ```ts
 * // src/i18n/server.ts
 * import { createGetI18n } from "@comvi/next";
 * import { options, routing } from "./routing";
 *
 * export const getI18n = createGetI18n({
 *   ...routing,
 *   ...options,
 *   timeZone: "UTC",
 *   loader: async (locale, ns) => (await import(`../locales/${ns}/${locale}.json`)).default,
 * });
 * ```
 */
export function createGetI18n<const NS extends readonly string[] = readonly string[]>(
  options: NextI18nOptions & { namespaces?: { readonly [I in keyof NS]: NsName<NS[I]> } },
): GetI18n {
  if ("now" in options)
    throw new TypeError(
      "[@comvi/next] `now` is not an option of createGetI18n: it runs once per server, so a clock given here would be every request's. A server render formats relative time at the request's time.",
    );
  const { locales, defaultLocale, loader, ...rest } = options;
  /**
   * One load per (request, locale, namespace), shared by the request's instances. Its own
   * signal, never aborted (nothing switches a server instance) and collected with the load: a
   * loader's listener on it does not outlive the request.
   */
  const fetch = cache((locale: string, ns: string) =>
    loader!(locale, ns, new AbortController().signal),
  );
  /** One instance per (request, locale, namespace set), its namespaces loaded. */
  const instance = cache((locale: string, nss: string): Promise<I18n> => {
    const i18n = createI18n({
      // The request's clock, taken without `Date.now()`: Next 16 `cacheComponents` stops a
      // prerender that reads `Date()`, `Date.now()` or `new Date()`, so this is the one clock a
      // render may read. Under it, a relative time rendered on the server is the prerender's
      // time until the browser hydrates.
      now: Math.round(performance.timeOrigin + performance.now()),
      ...rest,
      locale,
      namespaces: [...new Set([...(rest.namespaces || ["default"]), ...nss.split("\0")])].filter(
        Boolean,
      ),
      loader: loader && ((l, n) => fetch(l, n)),
    });
    return i18n.ready.then(() => i18n);
  });
  const requested = async (): Promise<string> => {
    const h = (await headers()).get(LOCALE_HEADER);
    return h && locales.includes(h) ? h : defaultLocale;
  };

  const get = async (
    o: { locale?: string; ns?: string | readonly string[] } = {},
    bound?: boolean,
  ) => {
    const locale = o.locale ?? (await requested());
    // Before any instance exists: an unsupported locale renders nothing.
    if (!locales.includes(locale)) notFound();
    const list: string[] = o.ns === undefined ? [] : typeof o.ns == "string" ? [o.ns] : [...o.ns];
    const key = [...new Set(list)].sort().join("\0");
    // A binding names the locale of the server useI18n() / <T> before the call awaits; any
    // other call leaves them alone.
    const r = bound ? bind(locale, instance, rest.namespaces || ["default"]) : undefined;
    const i18n = await instance(locale, key);
    if (r) r.d.set(key, i18n);
    const n = list[0] || "default";
    const x = core(i18n);
    return {
      i18n: i18n as ServerInstance,
      locale: i18n.locale,
      dir: i18n.dir,
      t: ((key: string, params?: Record<string, unknown>) =>
        node(x.tr(x.s(), key, params as never, n, node))) as never,
    };
  };
  // One argument: a plain call never binds (a stray `bind`, or `.map(getI18n)`'s index).
  const getI18n = ((o?: { locale?: string; ns?: string | readonly string[] }) =>
    get(o)) as unknown as GetI18n;
  // The binding, with the route's locale: read once, before any request API (never the
  // header's or the default locale).
  getI18n.bindServerHooks = (async (o: { locale?: unknown; ns?: string | readonly string[] }) => {
    const locale = o?.locale;
    if (typeof locale != "string" || !locale)
      throw Error(
        "[@comvi/next] a binding needs the route's locale: getI18n.bindServerHooks({ locale })",
      );
    return get({ locale, ns: o.ns }, true);
  }) as never;
  return getI18n;
}
