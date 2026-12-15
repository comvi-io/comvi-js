import type { Loader } from "@comvi/core";

/**
 * The catalog scope: the asynchronous context of one call of the app's loader on the server.
 * A request made inside it (by `event.$fetch`, the global `$fetch`, a Nitro route the loader
 * reached, with any context or headers) is the loader's catalog request; nothing else is.
 *
 * The store is Node's `AsyncLocalStorage`, which the module's Nitro plugin installs on
 * `globalThis` under a registered symbol: this file is in two separately built graphs (the Nuxt
 * app's server bundle and Nitro's), and in development the app's modules run in the Nitro
 * worker's realm, so only a global reaches both. No Node import here, so the browser build stays
 * free of it. Where no store is installed (a runtime without a real `AsyncLocalStorage`) there is
 * no scope: the loader runs as it is, and `inCatalogScope()` is false.
 */
const KEY = Symbol.for("@comvi/nuxt/catalog-scope");

/** The two methods of `AsyncLocalStorage` the scope uses. */
export interface CatalogStore {
  run<R>(store: true, callback: () => R): R;
  getStore(): unknown;
}

/** The installed store, or `undefined`: without it there is no scope (the header contract applies). */
export const catalogStore = () => (globalThis as { [KEY]?: CatalogStore })[KEY];

/**
 * Installs the store once per process. unenv's stand-in (a runtime without `node:async_hooks`)
 * marks itself `__unenv__` and loses the store at the first `await`: it is not installed.
 */
export function installCatalogScope(als: CatalogStore): void {
  const global = globalThis as { [KEY]?: CatalogStore };
  if (!global[KEY] && !("__unenv__" in als)) global[KEY] = als;
}

/**
 * Whether the code runs inside a call of the app's loader (a catalog request, or its
 * descendants); `undefined` when no store is installed.
 */
export const inCatalogScope = (): boolean | undefined => {
  const als = catalogStore();
  return als && !!als.getStore();
};

/**
 * The server's options: each call of the loader runs the app's loader inside the catalog scope. A
 * call made inside the scope (a Nitro route that a catalog request reached translates with
 * `useTranslation(event)`) is refused before the app's loader runs, so the load fails
 * (`load_failed`) instead of requesting the catalog again. Arguments, the returned promise and a
 * synchronous throw pass through unchanged; the factory's object is not changed.
 */
export function withCatalogScope<T extends { loader?: Loader }>(options: T): T {
  const loader = options.loader;
  return loader
    ? {
        ...options,
        loader: (locale, ns, signal) => {
          const als = catalogStore();
          return !als
            ? loader(locale, ns, signal)
            : als.getStore()
              ? Promise.reject(new Error("[@comvi/nuxt] a catalog request called the loader"))
              : als.run(true, () => loader(locale, ns, signal));
        },
      }
    : options;
}
