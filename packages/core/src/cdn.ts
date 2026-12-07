/**
 * @comvi/core/cdn — the loaders for the Comvi CDN and the Comvi API, and the catalog store.
 *
 * `cdn(base)` reads the CDN layout v1 UNCHANGED: the
 * platform publishes flat ICU catalogs at
 *
 *   <base>/<locale>.json        the platform's root namespace, `default`
 *   <base>/<ns>/<locale>.json   every other namespace
 *
 * ```ts
 * import { createI18n } from "@comvi/core";
 * import { cdn } from "@comvi/core/cdn";
 *
 * const i18n = createI18n({ locale: "en", loader: cdn("https://cdn.comvi.io/<distribution>") });
 * ```
 *
 * URLs are those of 0.7's `buildCdnUrl` (parity test): the same identifier check
 * (`[\w\-@.]`, no `.`/`..` segment), one trailing slash stripped. A query of `base` stays at
 * the end (`<base>/<ns>/<locale>.json?v=8`; `api()` adds it after its own parameters). The locale is the app's
 * spelling — never `canonicalize()`'s (`iw` stays `iw`). One request per URL with
 * `Accept: application/json` only (CORS-safelisted: the worker answers OPTIONS without
 * `Access-Control-Allow-Headers`), ONE timeout that also covers the body (the load settles
 * on it, so a body that never settles cannot hang the load), a check that the body is a
 * catalog object, no retries. `root` is the platform's literal `default`, not the
 * instance's default namespace; `root: false` puts every namespace in its own folder.
 *
 * `api(base, { key })` reads the same catalogs from the platform API with a project API
 * key (`GET <base>/v1/translations?locales=<l>&namespaces=<ns>`, `Authorization: Bearer`):
 * a server, a script or a development setup — a key in a browser bundle is readable by
 * anyone. Only the body's OWN properties are read (`namespaces[ns][locale]`; the platform
 * answers its canonical case, `pt-BR` for `pt-br`, so the one key equal in any case is
 * read when none is spelled exactly), and a body without the pair (the platform leaves
 * out unknown locales) fails with its own message.
 * In a store, an `api()` loader's catalogs are kept under the SHA-256 of its key, never the
 * key (where Web Crypto is missing the loader does not use the store): no store, and no map
 * of one, holds the credential, and two keys behind one URL never share a catalog.
 *
 * A signal that is already aborted is refused before any request, with or without a store.
 *
 * Without a `store` every load is its own request, and the caller's abort cancels it: the
 * instance already deduplicates its loads per (locale, namespace), and the browser's HTTP
 * cache revalidates (`max-age=30, must-revalidate`). With a {@link CatalogStore}
 * (`createCatalogStore()`) — the SSR case: ONE store per server
 * process, an instance per request — the loaders keep what they fetched, per URL: the
 * catalog, its ETag and when it was fetched.
 *
 * - Concurrent requests for a URL share ONE fetch; a caller that aborts stops waiting (its
 *   instance's flight settles on the signal) without cancelling it — the timeout is the
 *   fetch's own.
 * - A catalog younger than `ttl` (default 60 s) is answered from the store without a
 *   request. An older one is answered at once too, while ONE revalidation runs behind it
 *   (stale-while-revalidate): a conditional GET with `If-None-Match` when the
 *   response had an ETag the code can read. A 304 keeps the SAME catalog object, so its
 *   compiled messages (the compile cache is keyed by catalog identity) survive the
 *   revalidation; a 200 replaces it. A failure keeps the last good catalog
 *   (stale-on-error); a 304 and a failure both count as fetched now, so the next
 *   revalidation waits another `ttl`. Ages are read from the monotonic clock
 *   (`performance.now()`), never the wall clock: a prerender may reject `Date.now()`
 *   (Next.js Cache Components does).
 * - A failed fetch with nothing stored is not remembered (its entry is removed): the next
 *   request fetches again (the instance remembers its failed pairs itself).
 * - Every instance gets the catalog BY REFERENCE: catalogs are immutable once attached.
 *
 * With `next` the store is not used: each load is a `fetch` that Next's fetch cache handles as
 * `next` says (`revalidate: 0`: a request every time), so a prerendered page revalidates with the
 * catalog its request render reads. Next's request memoization does not dedupe these requests:
 * the loader passes a `signal`.
 *
 * A store has no module-wide default: a default costs about 165 B min+gz (size row `core-icu-cdn-store`) in
 * every bundle that loads from the CDN, over the core's size ceiling, so a server says which
 * process-level store its requests share (the SSR bindings create it). In a
 * browser the CDN's ETag is not exposed cross-origin (the worker sends no
 * `Access-Control-Expose-Headers`), so a store there never sends `If-None-Match` and no
 * request leaves the CORS-safelisted set.
 *
 * `fallback`: bundled catalogs for when the CDN cannot answer — a network
 * error, a non-2xx status, a body that is not a catalog or the timeout; never an abort.
 * Keys are `"<locale>"` (the root namespace) or `"<locale>:<ns>"`, values functions that
 * return THE CATALOG (flat or nested), as a `Loader` does — never a module: a dynamic `import()`
 * keeps the files out of the main bundle, and `.then((m) => m.default)` takes the catalog out:
 *
 * ```ts
 * cdn(base, { fallback: { de: () => import("./locales/de.json").then((m) => m.default) } })
 * ```
 */

import type { Catalog } from "./compile/cache";
import type { CatalogInput } from "./flat";
import { N } from "./state";
import type { Loader } from "./instance";

/**
 * What a `fallback` entry returns: the catalog itself, flat or nested — never a module (a key or
 * a group named `default` is data).
 */
export type CdnFallback = () => CatalogInput | Promise<CatalogInput>;

/**
 * What one fetch brought: the catalog and the response's headers (a 304 rejects, as any
 * non-2xx). The loaders' seam with a store; not exported.
 */
type Fetched = [catalog: Catalog, response: { headers: Headers }];

/** The store as the loaders call it: the catalog under `key`, stored or fetched by `load`. */
interface Store {
  g(
    key: string,
    load: (headers: Record<string, string>) => Promise<Fetched>,
  ): Catalog | Promise<Catalog>;
}

declare const OPAQUE: unique symbol;

/**
 * Where `cdn()` and `api()` keep the catalogs they fetched (see the module comment). Opaque:
 * make one with {@link createCatalogStore} and pass it as the `store` option; nothing on it
 * is callable, and an app cannot implement one.
 */
export interface CatalogStore {
  readonly [OPAQUE]: true;
}

export interface CatalogStoreOptions {
  /** Milliseconds a catalog is answered without revalidation. Default 60 000. */
  ttl?: number;
}

export interface CdnOptions {
  /**
   * The namespace published at `<base>/<locale>.json`. Default `"default"` (the
   * platform's); `false`: every namespace at `<base>/<ns>/<locale>.json`.
   */
  root?: string | false;
  /** Milliseconds for the whole request, body included. Default 10 000. */
  timeout?: number;
  /** Next.js fetch cache options, passed through as `fetch(url, { next })`. */
  next?: { revalidate?: number | false; tags?: string[] };
  /** Bundled catalogs by `"<locale>"` (root namespace) or `"<locale>:<ns>"`, for when the CDN cannot answer. */
  fallback?: Readonly<Record<string, CdnFallback>>;
  /** The `fetch` to call (a keep-alive agent on a server, a test double). Default: the global one. */
  fetch?: typeof fetch;
  /**
   * A store to share fetches and keep catalogs in (a server: one per process). Default: none.
   * Not used with `next`: each load is a `fetch` that Next's fetch cache handles as `next` says
   * (`revalidate: 0`: a request every time).
   */
  store?: CatalogStore;
}

export interface ApiOptions {
  /** A project API key with read access to translations. Never put it in a browser bundle. */
  key: string;
  /** Milliseconds for the whole request, body included. Default 10 000. */
  timeout?: number;
  /** The `fetch` to call. Default: the global one. */
  fetch?: typeof fetch;
  /** A store to share fetches and keep catalogs in. Default: none. */
  store?: CatalogStore;
}

const P = "[@comvi/core/cdn] ";

/** A store: see the module comment. */
export const createCatalogStore = ({ ttl = 6e4 }: CatalogStoreOptions = {}): CatalogStore => {
  /** Per key: catalog, its ETag, when it was fetched, the fetch in flight. */
  const m = new Map<
    string,
    { c?: Catalog; e?: string | null; t: number; p?: Promise<Catalog> | 0 }
  >();
  const s: Store = {
    g(k, load, e = m.get(k) || { t: 0 }) {
      m.set(k, e);
      // One fetch in flight per key; a catalog younger than `ttl` needs none. The ETag is
      // stored only with a catalog, so a 304 always has one to keep.
      if (!e.p && !(e.c && performance.now() - e.t < ttl))
        e.p = load(e.e ? { "If-None-Match": e.e } : {})
          .then(
            ([c, r]) => ((e.e = r.headers.get("etag")), c),
            // A 304 (not ok: the loaders throw on it) and a failure keep the stored object
            // — and its compiled messages — for another `ttl`; with none stored it fails
            // and the key is forgotten (a failed URL is not kept for the life of the store).
            (x) => e.c || Promise.reject((m.delete(k), x)),
          )
          .then((c) => ((e.t = performance.now()), (e.p = 0), (e.c = c)));
      // A stored catalog is answered at once, even while it is revalidated.
      return (e.c || e.p) as Catalog | Promise<Catalog>;
    },
  };
  return s as unknown as CatalogStore;
};

/** A locale or namespace identifier: `[\w\-@.]`, never `.` or `..`. */
const ID = /^(?!\.\.?$)[\w\-@.]+$/;

/**
 * The loader of `cdn()` and `api()`: `url(locale, ns, root)` is what to fetch.
 */
const mk = (
  url: (l: string, n: string, root: string | false) => string,
  { root = "default", timeout = 1e4, next, fallback, fetch: f, store }: CdnOptions,
): Loader => {
  // An own, prototype-free copy: a locale never reaches `Object.prototype` members.
  const fb = N<CdnFallback>(fallback);
  return async (l, n, signal) => {
    if (!ID.test(l) || !ID.test(n)) throw Error(P + `invalid locale or namespace: ${l}/${n}`);
    // Tolerates a direct call without a signal (outside the Loader contract). A signal that
    // is already aborted is refused before any request.
    if (signal?.aborted) throw signal.reason;
    const u = url(l, n, root);
    /**
     * One request, with its own timeout for the whole of it, body included. Without a
     * store the caller's abort cancels it; with one it is shared, so no caller's abort
     * reaches it (the instance stops waiting by itself: its flight settles on the signal).
     */
    const load = (x: Record<string, string>, s?: AbortSignal) =>
      new Promise<Fetched>((ok, ko) => {
        // Every way the load settles (the body, the timeout, the caller's abort) clears the
        // timer and the caller's listener at once, even when the transport never settles.
        const end = () => (clearTimeout(tm), s?.removeEventListener("abort", k));
        const y = (v: Fetched) => (end(), ok(v));
        const no = (e: unknown) => (end(), ko(e));
        const c = new AbortController();
        // Aborts the request and settles the load with the reason, even when the body never
        // settles. Called by the timeout and the caller's abort themselves, never through a
        // listener on `c.signal`: the transport holds that signal and may set its `onabort`.
        const a = (e?: unknown) => (c.abort(e), no(c.signal.reason));
        const tm = setTimeout(() => a(Error(P + `timeout ${timeout} ms: ${u}`)), timeout);
        // The caller's abort rejects with an AbortError (as `fetch` does). Removed when the
        // load settles (`end`): a long-lived signal (a server's, passed to every load) keeps none.
        const k = () => a();
        s?.addEventListener("abort", k);
        // An async IIFE that settles the load itself, not `fetch().then()`: one microtask
        // fewer per step, so a body that has settled wins over an abort that lands right
        // after (tests/cdn/loader).
        (async () => {
          const r = await (f || fetch)(u, {
            headers: { Accept: "application/json", ...x },
            signal: c.signal,
            next,
          } as RequestInit);
          if (!r.ok) throw Error(P + `HTTP ${r.status}: ${u}`);
          const d = (await r.json()) as Catalog;
          if (!d || typeof d != "object" || Array.isArray(d))
            throw Error(P + `not a catalog: ${u}`);
          y([d, r]);
        })().catch(no);
      });
    try {
      // With `next` the fetch is Next's to cache: a store would answer from process memory
      // and a prerender would never revalidate.
      return store && !next
        ? await (store as unknown as Store).g(u, load)
        : (await load({}, signal))[0];
    } catch (e) {
      if (signal?.aborted) throw e;
      const x = fb[l + ":" + n] || (n === root && fb[l]);
      if (!x) throw e;
      // The catalog itself, as a loader returns it: nothing is unwrapped or guessed.
      return x();
    }
  };
};

/**
 * The end of `base`'s pathname (one trailing slash dropped), then its query (`$1`): the catalog
 * path goes in front of the query. Locales and namespaces are `ID`s: no `$` in a replacement.
 */
const END = /\/?(\?|$)/;

/** A loader that reads CDN v1 under `base`. */
export const cdn = (base: string, o: CdnOptions = {}): Loader =>
  mk((l, n, root) => base.replace(END, (n === root ? "" : "/" + n) + "/" + l + ".json$1"), o);

/** `o[k]` when it is `o`'s own property: an id never reaches `Object.prototype` members. */
const own = (o: unknown, k: string): any =>
  o && Object.prototype.hasOwnProperty.call(o, k) ? (o as Record<string, unknown>)[k] : undefined;

/** A loader that reads the platform API under `base` (e.g. `https://api.comvi.io`) with a project API key. */
export const api = (base: string, o: ApiOptions): Loader => {
  // In both builds: without it every request would carry `Bearer undefined`.
  if (!o?.key) throw TypeError(P + "api(base, { key }): `key` is required");
  const s = o.store as unknown as Store | undefined;
  // The store partition of this key: its SHA-256, never the key itself, so neither a store
  // nor its map holds the credential; two keys behind one URL never share a catalog. Without
  // Web Crypto (or when `digest()` fails) there is no partition that two copies of the core
  // sharing the store could not both pick, so the loader bypasses the store: each load is its
  // own request.
  const part = (async () => {
    try {
      return [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(o.key))),
      ]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      return "";
    }
  })();
  return mk(
    (l, n) =>
      base.replace(END, (_, q) => `/v1/translations?locales=${l}&namespaces=${n}` + (q && "&")),
    {
      ...o,
      // The body is `{ locales, namespaces: { [ns]: { [locale]: catalog } } }`: the
      // response's `json()` answers the requested catalog, and refuses a body without it.
      async fetch(u, i) {
        const r = await (o.fetch || fetch)(u, {
          ...i,
          headers: { ...(i!.headers as Record<string, string>), Authorization: "Bearer " + o.key },
        });
        const q = new URL(u as string, "http://_").searchParams;
        const l = q.get("locales")!;
        const n = q.get("namespaces")!;
        return {
          ok: r.ok,
          status: r.status,
          headers: r.headers,
          async json() {
            const c = own(own(await r.json(), "namespaces"), n);
            // The platform keys a catalog by its canonical case (`pt-br` asked, `pt-BR`
            // answered): the one own key equal to `l` in any case; of several, `l` exactly.
            const m = Object.keys(c || {}).filter((k) => k.toLowerCase() == l.toLowerCase());
            const v = own(c, m[1] ? l : m[0] || l);
            if (!v) throw Error(P + `${l}/${n} is not in the response: ${u}`);
            return v;
          },
        } as Response;
      },
      store:
        s &&
        ({
          g: (k, load) =>
            part.then((p) => (p ? s.g(k + "\0" + p, load) : load({}).then((r) => r[0]))),
        } satisfies Store as unknown as CatalogStore),
    },
  );
};
