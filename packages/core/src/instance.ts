/**
 * `createI18n` — the instance A factory over closures: no class, no `#private` (contract test).
 *
 * State is ONE immutable snapshot (state.ts) replaced on every change and announced to
 * `on()` subscribers synchronously. Nothing on a read path (`t`, `has`, `locale`, `dir`,
 * `ready`, `rev`) publishes: a binding may read inside a reactive derivation (Svelte
 * `$derived`, Vue `computed`) where a synchronous emit is an error.
 *
 * Catalog keys and loader requests use the locale AS THE APP SPELLS IT (`pt-BR`, `iw`):
 * the platform canonicalizes separator and case only, so `canonicalize()`'s output
 * (`he` for `iw`) would address a catalog that does not exist. The canonical form is
 * computed alongside and is what Intl receives; a tag that does not canonicalize is
 * refused BEFORE anything renders it (`invalid_locale`).
 *
 * Loading: one flight per (locale, namespace), deduped; each pair settles on its own.
 * `setLocale(l)` switches when the target needs nothing (synchronously, inside
 * the call) or when its loads settle with a catalog of `l`'s own chain (`l` or a parent:
 * `pt-BR` → `pt`) in place for at least one active namespace; fallback-locale failures
 * never block. The switch waits for the namespaces active when it was called; one activated
 * while it is pending loads for the locale on screen, then for the target right after the
 * switch (a consumer's hold during the switch a plugin's `setup` started loads for the target
 * alone, see `Core.h`). A failed pair is remembered (no refetch on every switch) until
 * `setLocale()` targets its locale again or `load()` names its namespace. A switch superseded by
 * a later one, and every load of a locale that left the chain, is aborted.
 * A parent's failed load (`pt` while switching to `pt-BR`) is reported only when the
 * locale's own load of that namespace failed too: a regional catalog published without
 * its parent is not a failure. A fallback locale's failure is always reported.
 *
 * The reporter is isolated: an `onError` that throws neither breaks the render nor the
 * load bookkeeping (its error is rethrown from a `setTimeout`, like a subscriber's).
 */
import { render, type Catalog, type Compiled, type Rendered } from "./compile/cache";
import { arg, type Env, type Params } from "./compile/scanner";
import { defaultOnError, noop, reporter, type I18nError, type OnError } from "./errors";
import { flat, type CatalogInput } from "./flat";
import { canonicalize, dir as dirOf, parents } from "./locale";
import { find, mk, N, put, whole, type Mark, type State, type Store } from "./state";
import type { NsArg, NsName, RichParts, TFor } from "./types";

declare const __DEV__: boolean;
declare const __VERSION__: string;

/**
 * Loads one catalog: flat keys → ICU messages. Rejects to report `load_failed`; a result that is
 * not a catalog (`null`, an array) fails the same way.
 */
export type Loader = (
  locale: string,
  ns: string,
  signal: AbortSignal,
) => Promise<CatalogInput | Catalog>;

/**
 * A plugin: `createI18n` sets it up; the returned function runs on `destroy()`. A binding may also
 * tear it down while the instance lives and call `setup` again on the same instance afterwards
 * (Strict Mode, `<Activity>` in `@comvi/next`): each `setup` call is undone by its own teardown.
 */
export interface Plugin {
  name: string;
  setup(i18n: I18n): void | (() => void);
}

export interface I18nOptions {
  /**
   * The locale, as the app spells it (`en`, `pt-BR`). One that is not a tag (`""`, `"!!"`) is a
   * configuration error: `createI18n()` throws a `RangeError` before plugins or the loader run.
   * A missing translation is a different situation: a valid tag with no catalog, or one `Intl`
   * has no data for, loads and falls back as usual. Match a locale from a URL, cookie or header
   * against the supported locales BEFORE `createI18n()`.
   */
  locale: string;
  /**
   * Locales `t()` falls back to after the locale's own parents (`pt-BR` → `pt`): one, a
   * list, or a list per locale with a `default` list for the others. An entry that is not a
   * tag is reported (`invalid_locale`) and left out, not thrown. Configuration is immutable
   * after creation.
   */
  fallbackLocale?: string | readonly string[] | Readonly<Record<string, readonly string[]>>;
  /**
   * Flat catalogs of the `default` namespace, by locale. Merged per locale with `catalogs`:
   * a `default` slot of a locale that `catalogs` also has is the `catalogs` one (a server
   * payload wins over inline messages), the other locales come from here.
   */
  messages?: Readonly<Record<string, CatalogInput>>;
  /**
   * Catalogs (flat or nested) by namespace, then locale. A `null` slot is one whose load failed
   * on the server (`handover()`): not asked for again until `load(ns)` or a switch to its locale.
   * For the `default` namespace a slot here wins over `messages` of the same locale, a
   * `null` one too; the slots are merged by locale, never key by key. Catalogs and payloads are
   * plain data objects, read by their OWN keys; what inherited properties do is not defined.
   */
  catalogs?: Readonly<Record<string, Readonly<Record<string, CatalogInput | null>>>>;
  loader?: Loader;
  /** Namespaces loaded from the start. Default `["default"]`. */
  namespaces?: readonly string[];
  plugins?: readonly Plugin[];
  /**
   * IANA time zone of the Date formatters of `@comvi/core/format` (SSR bindings pass the
   * server's). A plain `{x}` prints a Date as `String(date)`, without it.
   */
  timeZone?: string;
  /**
   * Epoch ms that `formatRelativeTime` (`@comvi/core/format`) counts from, fixed for the
   * instance's life (tests, a pinned server clock). Default: the clock.
   */
  now?: number;
  /**
   * The server's clock at its render, from `handover()` (`createI18n({ ...options,
   * ...payload })`): `formatRelativeTime` counts from it, so the browser renders what the
   * server rendered. A binding's `useFormat()` counts from it for a component's hydration
   * only, from the browser's clock for every other render (a component mounted after the
   * hydration too). `now` wins over it.
   */
  serverNow?: number;
  /** Named Intl options for `@comvi/core/format`: `formatNumber(i18n, n, "price")`. */
  formats?: {
    number?: Readonly<Record<string, Intl.NumberFormatOptions>>;
    date?: Readonly<Record<string, Intl.DateTimeFormatOptions>>;
  };
  /**
   * Every problem, as a coded {@link I18nError}. Default: development console, production
   * silent. `missing_key`: the key is absent, a catalog of the namespace is in place for the
   * read's chain (its locale, parents, fallback locales; a per-call `{ locale }` / `{ ns }`
   * counts), and every pair of that chain is settled — in place or failed, with no load of it
   * in flight (a request has priority over a catalog `add()`ed meanwhile; a retry makes the
   * pair unknown again); with a loader a pair never requested or still loading keeps it
   * unknown (no report), without one the catalogs in place are complete. Reported at the
   * read. `load_failed`: a load failed. A namespace with no catalog of the read's chain (a
   * typo) is no report; development warns. A read diagnostic (`missing_key`, `missing_param`,
   * `syntax`) reaches it once per instance and (code, locale, ns, key, param) — until a
   * catalog of that namespace is added, loaded or handed over; `load_failed` and
   * `invalid_locale` are reported per event. A key a fallback locale answers is no report.
   * A `load(ns)` made inside `onError` for the pair whose `load_failed` it receives joins the
   * request that is ending, does not ask the loader again and resolves with that failure; to ask
   * again, retry from a microtask or later.
   */
  onError?: OnError;
  /**
   * What a read with no message for the key renders — a missing key, and a namespace still
   * loading or with no catalog. Default: the key.
   */
  missing?: (key: string, locale: string, ns: string) => string;
}

export interface I18n {
  /** The current locale, as the app spells it. */
  readonly locale: string;
  readonly dir: "ltr" | "rtl";
  /**
   * Settles when the catalog loads in flight now have settled — loaded, failed or aborted
   * (never rejects). It says nothing about a namespace's catalog: a binding's `isReady`
   * tells whether one is in place for the locale on screen. The same promise object for as
   * long as the set of loads in flight does not change (a binding may throw it for
   * Suspense); one shared resolved promise when nothing loads.
   */
  readonly ready: Promise<void>;
  /**
   * Translates in the `default` namespace; `{ ns, locale }` in the params switch them per
   * call and `{ markers: false }` keeps an editor session from marking the output.
   * `ns`, `locale` and `markers` are options of the call, never params of the message; `default` is reserved. A message param or tag may not
   * have one of those names, nor one `<T>` keeps for itself: `i18nKey` (`i18n-key`), `components`,
   * `key`, `ref` and Vue's `ref_for`, `ref_key` and `onVnode…` hooks. The type generator and
   * `comvi check` refuse them.
   *
   * With no message for the key in the locale's chain it returns what `missing(key, locale,
   * ns)` returns (default: the key) — also while the key's namespace is still loading or has
   * no catalog of the chain, when no `missing_key` is reported (see `onError`). `t()` never
   * returns a placeholder: a UI that should not show that text renders its own, checking a
   * binding's `isReady` first, then `isFetching`. `isReady === false && isFetching === false`
   * means the text is not available, not necessarily that a load failed.
   */
  t: TFor<"default", RichParts>;
  /** `t()` bound to namespace `name`. With generated catalogs, a declared namespace. */
  ns<N extends NsArg<string>>(name: N): TFor<N, RichParts>;
  /**
   * Loads what `locale` needs for the namespaces active NOW — those of the `namespaces`
   * option and those a component's `useI18n(ns)` holds; one held later loads after the
   * switch — keeping the current locale on screen meanwhile, then switches — inside the
   * call when nothing needs loading. A later call wins from the moment it is made: this one
   * then never switches and resolves once its loads settle or are aborted, a failed one too.
   * A subscriber may call it: the last call wins, and no order of notifications is promised (a
   * later subscriber may read the final locale twice). A loader only fetches a catalog: a
   * synchronous call from a loader or an abort listener is not supported. The latest call
   * switches when at least one namespace it waited for has a catalog of `locale`'s own chain in
   * place (`de-AT`, or its parent `de`); a namespace whose load failed then renders its fallback.
   *
   * Resolves with the failure or with nothing, and does not reject for a failed load or an
   * invalid tag. It resolves with an `Error`, keeping the old locale, only when `locale`'s own
   * load failed in EVERY namespace the latest call waited for and none of them has such a catalog
   * (a cached one included; with no loader nothing fails, and the call switches): the loader's
   * own error when it is an `Error` (the same object), else an `Error` whose `cause` is what the
   * loader rejected with (an `Error` of another realm, or with a `then` property, a getter
   * included, is wrapped too); an invalid tag resolves with a `RangeError`.
   * Every other call resolves `undefined`: switched, already there, overtaken by a newer call
   * (read `i18n.locale` for what is on screen), or made on a destroyed instance. Failures are
   * reported through `onError` either way.
   */
  setLocale(locale: string): Promise<Error | undefined>;
  /**
   * Loads namespace `ns` for the current locale's chain, asking its failed loads again (the
   * explicit retry): a route's preload, a server's before it renders. It does not keep `ns`
   * active — a later `setLocale()` loads it only while a component's `useI18n(ns)` holds it
   * (or the `namespaces` option names it); the loaded catalogs stay cached.
   *
   * Resolves with the failure or with nothing, and does not reject for a failed load. The result
   * is decided for the locale on screen when the call was made, whatever a switch does meanwhile:
   * an `Error` when, as its loads settle, that locale's own load of `ns` failed and no catalog of
   * `ns` from that locale's own chain (`de-AT`, its parent `de`) is in place — the loader's own
   * error when it is an `Error` (the same object), else an `Error` whose `cause` is what the
   * loader rejected with (an `Error` of another realm, or with a `then` property, a getter
   * included, is wrapped too). Every other call resolves `undefined`: a parent's or a fallback
   * locale's failure alone, a load a switch aborted before that locale's own load of `ns` failed,
   * a call made on a destroyed instance. A call made before `destroy()` resolves by the rule
   * above as its loads settle or are aborted. A fallback locale's catalog can make a binding's
   * `isReady` true while this resolves with an `Error`.
   */
  load<N extends string>(ns: NsName<N>): Promise<Error | undefined>;
  /** Adds messages to (locale, ns) — by reference into an empty pair, else as a patch layer. */
  add<N extends string>(locale: string, messages: CatalogInput, ns?: NsName<N>): void;
  /**
   * Whether `key` has a message in namespace `ns` (default `default`) for `locale` (default:
   * the current one) or its fallback chain. `fallback: false` looks in `locale` alone —
   * neither its parents (`pt-BR` → `pt`) nor the fallback locales. A `locale` that is not a tag
   * is reported (`invalid_locale`) and answered for the current locale, as `t()` renders it.
   * Never warns.
   */
  has<N extends string>(
    key: string,
    opts?: { ns?: NsName<N>; locale?: string; fallback?: boolean },
  ): boolean;
  /** Subscribes to every published change. Returns the unsubscribe function. */
  on(fn: () => void): () => void;
  /** Revision of the published state. */
  rev(): number;
  /** Aborts every load, runs plugin teardowns, drops subscribers. Idempotent. */
  destroy(): void;
}

/** A locale's lookup chain: [catalog key as spelled, canonical tag] pairs, nearest first. */
export type Chain = readonly (readonly [string, string])[] & { o: number };

/** What `@comvi/core/internal` reaches through an instance. */
export interface Core {
  /** The published state. */
  s(): State;
  /**
   * Translates against any state of this instance (a published one, or a `view()`); `j`
   * joins a tag's children for its handler (a binding's node maker).
   */
  tr(state: State, key: string, params?: Params, ns?: string, j?: Env["j"]): Rendered;
  /**
   * `has()` bound to a state of this instance (a published one, or a `view()`) or to a getter of
   * one (read at each call), and to namespace `ns` for a call whose options name none (a
   * binding's `useI18n(ns)`).
   */
  has(state: State | (() => State), ns: string): I18n["has"];
  /**
   * Development builds only: a render declared namespace `ns` (a `useI18n(ns)` in a render or
   * a setup) while nothing holds it — its hold comes at the commit or mount, which Suspense
   * may delay past the idle-read check. Until that hold, a read of `ns` is not reported as
   * idle. Not a hold: nothing loads for it, and a render that never commits keeps only this
   * development marker.
   */
  p?(ns: string): void;
  /** The lookup chain of a locale. */
  ch(locale: string): Chain;
  /** The options the instance was made with (`timeZone`, `now`, `formats` for `/format`). */
  o: I18nOptions;
  /**
   * Hold counts by namespace; the active set is the keys above 0. Its keys are every
   * namespace the instance ever needed (pinned, held or `load()`ed) — what `handover()` hands
   * over and the editor's `state().ns`, whatever the counts are now.
   */
  k: Record<string, number>;
  /** Pairs whose load failed (the negative cache), by `locale + "\0" + ns`. */
  b: ReadonlyMap<string, unknown>;
  /**
   * A consumer holds namespace `ns`: it joins the active set and what the displayed
   * locale's chain lacks of it loads, WITHOUT asking its failed loads again — a binding holding
   * on every mount must not turn one failure into a refetch per mount (`load()` is the explicit
   * retry). Until a switch a plugin's `setup` started decides, it loads for the locale the
   * instance is going to instead: the `locale` option is what the instance is leaving, and loads
   * only if that switch fails (the switch's recovery), as a fallback or as a parent of the target
   * (`en` of `en-GB`). Counted before anything publishes. Returns the release (a second call of
   * it does nothing): at no consumer left the namespace leaves the active set (the next
   * `setLocale()` does not load it); nothing is aborted or evicted.
   */
  h(ns: string): () => void;
  /**
   * `isFetching` of namespace `ns` in `state` (see `coming` in createI18n); `f`: a load in flight
   * only — for a reader that holds nothing (Vue's `useI18n()` outside a component).
   */
  w(state: State, ns: string, f?: unknown): unknown;
  /**
   * `isReady` of namespace `ns` in `state` (see `usable` in createI18n), as a number: 0 (or
   * NaN) for none, above 1 when only a fallback locale's catalog is in (`isFallback`): no
   * catalog of the locale's own chain (it and its parents) is.
   */
  r(state: State, ns: string): number;
  /**
   * Above `0` while a switch a plugin's `setup` started (`detect()`) has loads in flight from the
   * creation: a binding's first-paint gate (`loading`, `suspense`) stays closed meanwhile, so the
   * catalog of the locale on screen (often the target's fallback, landing first) does not open
   * it. `0` from the publish that follows the settling of those loads, landed, failed or aborted
   * by a newer `setLocale()`: the switch has decided by then. Above `1` only until the switch
   * decides, which may be earlier (another plugin's prefetch still loads): what a hold (`h`)
   * reads. In both builds.
   */
  g: number;
  /**
   * Whether a switch is pending: the locale the instance is going to is not the one on screen. A
   * server render that waits for a namespace waits for that too, or it ends in a language the
   * instance leaves. `false` once the switch landed or failed, whatever else still loads; the end
   * of a switch is always published while anything loads.
   */
  t(): boolean;
  /**
   * A slot a server payload hands over after creation (a binding's handover):
   * it fully replaces the instance's slot, every time. A catalog BECOMES the slot (a key the
   * server no longer has is gone, `{}` is empty) and a failure of the pair is forgotten; `null`
   * (or none) means what `createI18n({ catalogs })` gives it — the pair joins the negative cache
   * (asked for again only by `load(ns)` or a switch to its locale) and a catalog in place for it
   * leaves, so the fallback the server rendered renders. Either way a load of the pair in flight
   * is aborted and its late answer ignored: a `load(ns)` waiting on it resolves `undefined` when
   * the server handed a catalog (`{}` too: the pair is loaded, by the server) and with an `Error`
   * for a `null`. Publishes only when something changed.
   */
  f(locale: string, ns: string, catalog?: CatalogInput | null): void;
  /**
   * `setLocale(locale)` of a binding's handover with its CURRENT payload's `catalogs`: a pair the
   * payload carries as `null` is the server's result — not asked for again, and the switch lands
   * through the fallback the server rendered, as a fresh mount does. Every other failure of the
   * target is retried and decides as in `setLocale()`, with the same outcome: an `Error` where
   * the switch is refused, else `undefined`.
   */
  L(
    locale: string,
    catalogs?: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  ): Promise<Error | undefined>;
  /**
   * A catalog as the instance accepts it (flat.ts), for a binding's render-local entry
   * (`view()`): flattened once per catalog object, a collision or an invalid leaf reported once.
   */
  n(locale: string, ns: string, catalog: CatalogInput): Catalog;
}

/** Instance → its internal seam; read by `@comvi/core/internal` only. */
export const CORE = new WeakMap<object, Core>();

/**
 * The version of the core that created an instance, on the instance under a registry symbol:
 * the one thing a second copy of the core can read from it (its `CORE` is not that copy's).
 */
export const VER: symbol = Symbol.for("comvi");

/**
 * The seam of `i18n` (its {@link Core}). Anything this copy of the core did not create throws,
 * the production build too: a binding resolving one `@comvi/core` while the app created its
 * instance with another (two versions, or one version installed twice) is the likeliest
 * cause, so production says `two copies of @comvi/core: <the instance's version>, <this
 * copy's>` — the first is `undefined` for an instance of a core older than 0.8, which carries
 * no tag, and for anything that is no instance at all. The tag is read only on a miss.
 * Development tells the cases apart: no tag; a tag of another version; a tag of this one,
 * which also comes with a copy or a Proxy of the instance (its tag is an own property).
 */
export const core = (i18n: I18n): Core => {
  const c = CORE.get(i18n);
  if (!c) {
    const v = (i18n as unknown as Record<symbol, string> | undefined)?.[VER];
    if (__DEV__ && !v)
      throw new TypeError(
        `[${reporter()}] not an instance of createI18n(), or it was created by a copy of @comvi/core older than 0.8`,
      );
    throw Error(
      __DEV__
        ? v == __VERSION__
          ? `[${reporter()}] this instance was not created by this copy of @comvi/core, though both are @comvi/core@${v}: one version is installed twice (install it once), or the instance is a copy or a Proxy of the real one (pass the instance itself; in Vue, toRaw() it), or the development and production builds of one install meet: two copies of the core are loaded, as on a dev server that leaves the package importing @comvi/core to Node (list that package in ssr.noExternal; where @comvi/core itself is left to Node too, NODE_OPTIONS=--conditions=development also works).`
          : `[${reporter()}] two copies of @comvi/core are loaded: the instance was created by @comvi/core@${v}, and a second copy, @comvi/core@${__VERSION__}, reads it. Put @comvi/core and every binding on one version and install it once.`
        : `two copies of @comvi/core: ${v}, ${__VERSION__}`,
    );
  }
  return c;
};

/**
 * The marking hook's setter, per instance: it sets (or, with `null`, clears) the
 * hook of an in-context editor session and publishes a state carrying it. Keyed by the
 * instance, so an instance created during another one's plugin setup never takes its
 * setter. Only `devtools()` reads it, for the instance it is set up on — a plugin's `setup`
 * gets the instance alone, and no seam of `/internal` re-exports it, so nothing marks
 * without `devtools()` installed.
 */
export const MS = new WeakMap<object, (f: Mark | null) => void>();

const D = "default";
const K = "\0";
/**
 * `ready` when nothing loads: one resolved promise, the same object every time; also what a
 * command of a destroyed instance returns (nothing failed).
 */
const R = /* @__PURE__ */ Promise.resolve() as Promise<undefined>;

/**
 * Every catalog object flattened so far, for every instance: its flat form and the keys it left
 * out. An SSR server makes an instance per request over the same loaded (or `messages`)
 * objects; each used to walk every key again, a catalog of strings included (2,000 keys: ~90 µs
 * of a ~130 µs request). A catalog is data the core never changes, read as given once.
 */
const FC = /* @__PURE__ */ new WeakMap<object, [Catalog, [string, 1 | 2][]]>();

/** Runs `f`; what it throws is rethrown outside the caller's loop, so the loop goes on. */
const safe = (f: void | (() => void)) => {
  try {
    // Only a function: an async `setup` (JS or a cast) left a promise here.
    if (typeof f == "function") f();
  } catch (e) {
    setTimeout(() => {
      throw e;
    });
  }
};

/** A load in flight: its promise, its abort, and whose parent it is now (see `get()`). */
type Flight = [Promise<unknown>, AbortController, (string | 0 | false)?];

export const createI18n = <const NS extends readonly string[] = readonly string[]>(
  o: I18nOptions & { namespaces?: { readonly [I in keyof NS]: NsName<NS[I]> } },
): I18n => {
  // Before anything runs: a failed creation leaves nothing behind.
  /**
   * The locale the instance is going to: the option (read once: an option getter cannot hand the
   * state a second answer), then the latest switch's target, or the locale kept once it failed.
   */
  let to = o.locale;
  if (!canonicalize(to)) throw RangeError(__DEV__ ? `[${reporter()}] invalid locale "${to}"` : to);
  // Configuration is immutable after creation: updating it by mutating what was passed is not
  // supported. Read as given, never written.
  const fb = o.fallbackLocale || 0;
  const h = o.onError || defaultOnError;
  /**
   * The read diagnostics reported, by namespace, then by id: the JSON of
   * `[code, locale, key, param]` (`[locale, key]` for a development fallback warning), so no
   * two tuples share an id. The value says what the report depends on: `[1, locale]` the chain
   * of the READ's locale (`missing_key`, the fallback warning), `[0, tag]` the slot that
   * answered (`missing_param`, `syntax` of a message: its locale's canonical tag). Kept by the
   * instance, never the module: a server's next request reports its own. Uncapped: it grows
   * with distinct problems, not with reads. Production without `onError` adds nothing to it (its
   * reporter is `noop`); made empty with the instance — made on the first report it measured
   * +17 B min+gz.
   */
  const dg: Record<string, Record<string, [unknown, string]>> = N();
  /** True the first time `id` is seen in namespace `n`; `v`: what it depends on. */
  const once = (
    n: string,
    id: unknown[],
    v: [unknown, string],
    m = (dg[n] ||= N()),
    k = JSON.stringify(id),
  ) => !m[k] && (m[k] = v);
  /**
   * A slot of (`l`, `n`) changed: forgets the reports that depend on it
   * — a read whose chain holds `l`, a message `l` answered. Contents decide, not the call:
   * a re-added or re-handed catalog the slot already renders changes nothing and re-arms
   * nothing; nor does a failed load.
   */
  const arm = (l: string, n: string, m = dg[n], t = canonicalize(l)) => {
    for (const id in m)
      if (m[id][0] ? chain(m[id][1]).some((y) => y[0] == l) : m[id][1] == t) delete m[id];
  };
  /** Reports an event (`load_failed`, `invalid_locale`) or a catalog's ingestion problem. */
  const report: OnError = (e) => safe(() => h(e));
  /**
   * Reports a read diagnostic once — counted before the call, so one whose handler threw counts
   * too; `w`: it depends on the read's chain (else on the slot that answered). Production
   * without `onError` reports nothing and keeps nothing.
   */
  const diag = (e: I18nError, w?: 1) =>
    once(e.ns!, [e.code, e.locale, e.key, e.param], [w, e.locale!]) && report(e);
  const rr: OnError = h == noop ? noop : diag;
  /** The render env of the `default` namespace (the fast path's); `ev` holds them by namespace. */
  const env: Env = { r: rr, n: D };
  const ev: Record<string, Env> = N();
  const load = o.loader;
  const subs = new Set<() => void>();
  /** Loads in flight, by `locale + "\0" + ns`. */
  const fl = new Map<string, Flight>();
  /** Loads that failed — the negative cache — with their errors. */
  const bad = new Map<string, unknown>();
  /**
   * What `setLocale()` / `load()` resolves with for the failed pair (l, n): the loader's own
   * error when it is an `Error` (the same object), else an `Error` whose `cause` is the reason
   * (`undefined`, `0`, a string: a falsy one too reads as a failure). Never throws, never
   * returns a thenable (a promise would adopt it): an `Error` with a `then` property (a getter
   * too, never called: a second read could differ), one from another realm, a reason whose
   * inspection throws (a revoked proxy) are wrapped too.
   */
  const fv = (
    l: string,
    n: string,
    e = bad.get(l + K + n),
    w = Error(__DEV__ ? `[${reporter()}] could not load "${n}" in "${l}"` : l + ":" + n, {
      cause: e,
    }),
  ): Error => {
    try {
      return e instanceof Error && !("then" in e) ? e : w;
    } catch {
      return w;
    }
  };
  /**
   * Hold counts by namespace. A namespace of the `namespaces` option starts at 1,
   * a pin never released; a key at 0 is a namespace needed once (held, `load()`ed, handed
   * over), no longer active. The active set is the keys above 0.
   */
  const cnt = N<number>();
  for (const n of o.namespaces || [D]) cnt[n] = 1;
  const act = () => Object.keys(cnt).filter((n) => cnt[n]);
  /**
   * Development: namespaces whose idle read was warned about (once each, per instance).
   */
  const idle = new Set<string>();
  /** Development: namespaces a render declared (`Core.p`) that no hold has followed yet. */
  const dec = new Set<string>();
  /** Development: per-call locale warnings printed, by canonical locale and namespace. */
  const pcw = new Set<string>();
  const downs: (void | (() => void))[] = [];
  let chains: Record<string, Chain> = N();
  let nch = 0;
  /** `ready` for the current set of flights; cleared whenever that set changes. */
  let rd: Promise<void> | 0 = 0;
  let seq = 0;
  let dead = 0;
  /** The marking hook; every state built from now on carries it. */
  let mf: Mark | null | undefined;
  let S: State;

  const err = (
    code: I18nError["code"],
    locale?: string,
    ns?: string,
    key?: string,
    cause?: unknown,
  ) => report({ code, key, locale, ns, cause });

  /** The canonical tag of `l`, or nothing after reporting `invalid_locale`. */
  const valid = (l: string): string | void => canonicalize(l) || void err("invalid_locale", l);

  /**
   * `l` and its parents (`o` of them), then each fallback locale and its parents. A tag
   * that does not canonicalize is reported (`invalid_locale`) and left out.
   */
  const chain = (l: string): Chain => {
    let ch = chains[l];
    if (!ch) {
      // A per-call locale may come from user input: the memo is bounded.
      if (++nch > 500) {
        chains = N();
        nch = 1;
      }
      const out = (chains[l] = ch = [] as unknown as Chain) as unknown as [string, string][];
      const walk = (k: string, c = valid(k)) =>
        c &&
        // Parents are canonical already; only the entry itself keeps the app's spelling.
        [k, ...parents(c)].forEach((x, i) => ch.some((y) => y[0] == x) || out.push([x, i ? x : c]));
      walk(l);
      ch.o = ch.length;
      ([] as string[])
        .concat(
          // `fb` is never null: the option, `0` for none.
          (typeof fb != "object" || Array.isArray(fb)
            ? fb
            : // Own entries only: `valueOf` is no locale's list.
              ((arg(fb as Params, l) || arg(fb as Params, D)) as readonly string[])) || [],
        )
        .forEach((k) => walk(k));
    }
    return ch;
  };

  /**
   * The locale a read with the per-call locale `x` renders in: `x` when it is a tag, else `l`
   * (an invalid one is reported once, its chain being memoized) — `t()` and `has()` alike.
   */
  const loc = (x: string | undefined, l: string) => (x && chain(x).o ? x : l);

  /** A state for locale `l`, a valid tag: `createI18n()` and `setLocale()` refuse any other. */
  const st = (rev: number, lrev: number, l: string, c: Store) => {
    const h = chain(l);
    return mk(rev, lrev, l, dirOf(h[0][1]), c, [...fl.keys()], h[0][1], mf);
  };

  /**
   * Replaces the state (its loads in flight are `fl`'s keys), aborts `a` when a flight left it,
   * and tells the subscribers; a throwing subscriber does not stop the rest.
   */
  const pub = (l = S.locale, c = S.c, a?: AbortController) => {
    S = st(S.rev + 1, S.lrev + +(l != S.locale), l, c);
    a?.abort();
    subs.forEach(safe);
  };

  /**
   * `c` with `m` layered at (l, n), after checking the locale and flattening the catalog
   * (flat.ts); with `u` (a load landing) under what the pair holds.
   */
  /**
   * `m` as a flat catalog (flat.ts): nested groups become flat keys; a collision or an invalid
   * leaf is left out and reported, in every build.
   */
  /** Catalogs this instance has taken, by the object given: a catalog is reported once, not per entry. */
  const fc = new WeakMap<object, Catalog>();
  /**
   * `a`: the catalog comes from `add()`, mostly made for the call. It bypasses the shared FC, as
   * in 0.8.0: sharing it cost each add() more than walking it (perf.mjs, the add() case). This
   * instance's own `fc` still remembers a catalog it had to flatten.
   */
  const fm = (l: string, m: CatalogInput, n: string, a?: unknown): Catalog => {
    let x = fc.get(m);
    if (!x) {
      // Flattened once per object for every instance (FC); what it left out is told to each,
      // once: the entry is in `fc` before `onError` runs, so a handler that `add()`s the same
      // object is not told again.
      let f = !a && FC.get(m);
      if (!f) {
        const left: [string, 1 | 2][] = [];
        f = [flat(m, (key, k) => left.push([key, k])), left];
        if (!a) FC.set(m, f);
      }
      // A catalog already flat is its own flat form and left nothing out (flat.ts): nothing for
      // this instance to remember, as before FC.
      if ((x = f[0]) != m) fc.set(m, x);
      f[1].forEach(([key, k]) =>
        report({
          code: "syntax",
          key,
          locale: l,
          ns: n,
          message: __DEV__
            ? k < 2
              ? `"${key}" is defined both as a flat key and through nesting; the first one is kept`
              : `the value of "${key}" is not a string or a group of strings; left out`
            : undefined,
        }),
      );
    }
    return x;
  };
  /**
   * What the negative cache holds for a pair a server payload handed over as `null`: the error a
   * `load(ns)` waiting on the pair resolves with (a payload's `null` aborted its flight).
   */
  const sf = (l: string, n: string) =>
    Error(__DEV__ ? `[${reporter()}] the server could not load "${n}" in "${l}"` : l + K + n);
  /** Re-arms what depends on (l, n) when the slot changes. */
  const ing = (
    c: Store,
    l: string,
    m: CatalogInput,
    n: string,
    u?: unknown,
    a?: unknown,
    r?: Store,
  ): Store => (valid(l) && (r = put(c, n, l, fm(l, m, n, a), u)) != c ? (arm(l, n), r!) : c);

  let c0: Store = N();
  const cats: Record<string, Readonly<Record<string, CatalogInput | null>>> = N(o.catalogs);
  // `messages` fills the `default` slots that `catalogs` leaves out: per locale, `catalogs`
  // wins (a `null` slot too), never the whole namespace. With
  // neither, `default` is an empty record: nothing to ingest.
  cats[D] = N(o.messages, cats[D]);
  // A `null` slot failed to load on the server (`handover()`): it starts in the negative
  // cache, so the browser asks for it only on an explicit retry (`load(ns)`, a switch to
  // its locale), and a consumer of it is not loading at hydration (a known result, as on
  // the server). Its cached value, an Error (`sf`), is what a `load(ns)` that waits on the pair
  // resolves with; a switch clears its target's failures first, `load(ns)` its namespace's.
  for (const n in cats)
    for (const l in cats[n])
      if (cats[n][l]) c0 = ing(c0, l, cats[n][l]!, n);
      else bad.set(l + K + n, ((cnt[n] |= 0), sf(l, n)));
  S = st(0, 0, to, c0);

  /**
   * `isReady`: a catalog of namespace `n` from the chain of the state's locale (the
   * locale on screen, its parents, the fallback locales) is in place — an empty one too. A
   * catalog of a locale outside the chain does not count. As a number: (1 + the place in the
   * chain of the first catalog in place) / the length of the locale's own chain (it and its
   * parents, `o`) — 0 for none, above 1 when only a fallback locale's catalog is in
   * (`isFallback`). An invalid tag in a view has no own chain: its fallback reads as above 1,
   * none as NaN.
   */
  const usable = (s: State, n: string, h = chain(s.locale), i = 0) => (
    h.some((x, j) => s.c[n]?.[x[0]] && (i = j + 1)),
    i / h.o
  );

  /**
   * Nothing of `n` is usable in the published state `s`, but a catalog of the locale a pending
   * switch goes to is in place: its text comes with the switch. Never in a `view()` (it has `x`),
   * nor for a namespace `handover()` gave a `null` for the locale on screen until something of it
   * changes: a hydration renders what the server did.
   */
  const near = (s: State, n: string) =>
    !s.x &&
    (s.c[n] != c0[n] || cats[n]?.[s.locale] !== null) &&
    !usable(s, n) &&
    usable(s, n, chain(to));

  /**
   * `isFetching`: a load of `n` is in flight in `s` (for any locale: a parent, a
   * fallback, the target of a pending switch), or the
   * instance has a loader and a pair of the chain of the state's locale is neither in place
   * nor failed — the load a consumer's hold makes (React holds at commit, Vue at mount, after
   * the render). A failed pair is a known result, so no catalog and nothing in flight is never
   * an endless loading state; so is a pair a render-local state carries as a server's `null`
   * (`x`, `view()`), even with a load of it in flight (the commit's `Core.f` aborts that load).
   * Or nothing of `n` loads and its text comes with the pending switch (`near`).
   */
  const coming = (s: State, n: string, f?: unknown): unknown =>
    s.ld.some((x) => x.endsWith(K + n) && !s.x?.includes(x)) ||
    (!f &&
      (near(s, n) ||
        (load &&
          chain(s.locale).some(
            (x) => !s.c[n]?.[x[0]] && !bad.has(x[0] + K + n) && !s.x?.includes(x[0] + K + n),
          ))));

  /**
   * A catalog of namespace `n` is in place for a pair of `q` (a chain, or its head) and every
   * pair of `q` is SETTLED — in place or failed, with no load of it in flight (a request has
   * priority over a catalog `add()`ed meanwhile, a retry makes a pair unknown again). With a
   * loader a pair never requested or still loading is unknown; without one the catalogs in
   * place are the complete set.
   */
  const known = (s: State, n: string, q: readonly (readonly [string, string])[]) =>
    q.some(([x]) => s.c[n]?.[x]) &&
    (!load ||
      // A pair a render-local view carries as failed is settled, its live flight superseded (as
      // in `coming()`): the commit's `Core.f` aborts it.
      q.every(([x]) =>
        s.x?.includes(x + K + n)
          ? 1
          : (s.c[n]?.[x] || bad.has(x + K + n)) && !s.ld.includes(x + K + n),
      ));

  /** The message `look()` found last; copied by the caller before anything can call back. */
  let hit: Compiled;

  /** The chain index where `key` is found in namespace `n` (its message in `hit`), or -1. */
  const look = (s: State, key: string, n: string, ch: Chain): number => {
    const cs = s.c[n];
    for (let i = 0, x; cs && i < ch.length; i++)
      if ((x = cs[ch[i][0]]) && (hit = find(x, key)!) != null) return i;
    return -1;
  };

  /**
   * `has()` against the state `g` gives (the published one, or a binding's `view()`): `n` is the
   * namespace when `q` names none (a binding's `useI18n(ns)`). Options are read from the
   * object's OWN properties, as `t()` reads its params. The state is read again after the locale
   * is resolved: an `onError` that reports an invalid one may change it, and the lookup sees that.
   */
  const has = (g: () => State, key: string, q?: object, n = D): boolean => {
    const ch = chain(loc(arg(q as Params, "locale") as string, g().locale));
    return (
      look(
        g(),
        key,
        (arg(q as Params, "ns") as string) || n || D,
        arg(q as Params, "fallback") === false ? (ch.slice(0, ch.o && 1) as unknown as Chain) : ch,
      ) >= 0
    );
  };

  const tr = (s: State, key: string, p?: Params, n = D, j?: Env["j"]): Rendered => {
    let l = s.locale;
    let r: Rendered;
    let x: unknown;
    // Per-call options are read from the params object's OWN properties. An invalid
    // per-call locale is reported once (its chain is memoized), then falls back to `l`.
    if (p) {
      n = (arg(p, "ns") as string) || n;
      l = loc(arg(p, "locale") as string, l);
      x = arg(p, "markers");
    }
    // An empty namespace is the default one (`i18n.ns("")`, `useI18n("")` and its `<T>`).
    n ||= D;
    const ch = chain(l);
    // Development: a per-call locale (not the one on screen) whose own chain has no catalog of the
    // namespace in place or in flight, whose own load did not fail (a failed requested locale
    // has been reported; a silently failed parent does not count), and which the instance does
    // not load: with a loader, the instance loads the chain of its locale for a namespace that
    // is active or declared. `t()` reads only what is in place, so nothing will fill it. Once
    // per instance, canonical locale and namespace, kept apart from `idle`.
    let pc: unknown;
    if (__DEV__ && l != s.locale) {
      // The failure keys name the locale as requested; the dedup key its canonical tag.
      const id = ch[0][0] + K + n;
      const dk = ch[0][1] + K + n;
      if (pcw.has(dk)) pc = 1;
      else {
        const own = ch.slice(0, ch.o);
        // A pair a server handover carries as failed is settled: nothing to warn about, and the
        // generic idle warning stays silent too (`pc`).
        if (s.x?.includes(id)) pc = 1;
        else if (
          (pc =
            !own.some((x) => s.c[n]?.[x[0]] || s.ld.includes(x[0] + K + n)) &&
            !bad.has(id) &&
            // An active or declared namespace is loaded for the chain of the locale on screen:
            // a locale of the call's own chain in it that has not failed will bring a catalog.
            !(
              load &&
              (cnt[n] || dec.has(n)) &&
              own.some(
                (x) =>
                  !bad.has(x[0] + K + n) &&
                  !s.x?.includes(x[0] + K + n) &&
                  chain(s.locale).some((y) => y[0] == x[0]),
              )
            ))
        ) {
          pcw.add(dk);
          const q = JSON.stringify;
          const w = reporter();
          const add = `i18n.add(${q(l)}, catalog${n == D ? "" : ", " + q(n)})`;
          console.warn(
            `[${w}] "${key}" is read with the locale "${l}" (namespace "${n}"), which has no catalog and which nothing loads: t() reads only catalogs already in place. ` +
              // The adapters take no core `catalogs`: Nuxt's is a directory its loader reads,
              // and a Next.js browser instance is made from the page's payload.
              (w == "@comvi/nuxt" && n == D
                ? `Put the catalog in \`comvi.messages\` or call ${add}`
                : w == "@comvi/next" || w == "@comvi/nuxt"
                  ? `Call ${add}`
                  : n == D
                    ? `Put the catalog in the \`messages\` option or call ${add}`
                    : `Put the catalog in the \`catalogs\` option (catalogs[${q(n)}][${q(l)}]) or call ${add}`) +
              (load
                ? `, or name "${l}" in \`fallbackLocale\` while the namespace is loaded for the locale on screen`
                : ""),
          );
        }
      }
    }
    const i = look(s, key, n, ch);
    if (i >= 0) {
      // A fallback locale answered: no report, a development warning once per
      // (locale, namespace, key) — only when the locale's OWN chain has a settled catalog of
      // the namespace (the rule of `missing_key` over that chain), so a locale still loading,
      // failed or untranslated on purpose prints nothing. `hit` is read first: nothing here
      // calls back into the instance before the render.
      const m = hit;
      if (__DEV__ && i >= ch.o && known(s, n, ch.slice(0, ch.o)) && once(n, [l, key], [1, l]))
        console.warn(
          `[${reporter()}] "${key}" has no translation in "${l}" (namespace "${n}"); rendered from "${ch[i][0]}"`,
        );
      // The env names the namespace: a nested t() of another namespace renders
      // with its own, so the outer message's reports keep theirs. One per namespace, kept
      // while its joiner is the same (a list alternating `<T>` and `<T ns>` rebuilds nothing).
      const v = ev[n];
      r = render(m, p, ch[i][1], v && v.j == j ? v : (ev[n] = { r: rr, j, n }));
    } else {
      // Development: a read of a namespace with no catalog in the chain —
      // with a loader: no consumer, no load in flight and no failed load (a known result), so
      // nothing will load it; without one: nothing ever will. A render's `useI18n(ns)` marks
      // `ns` declared until its hold (`Core.p`). Checked again after the render's task (a
      // timer): a component's hold lands at its commit or mount, after the render that read —
      // a `<T ns>` beside `useI18n(ns)` is not idle. Once per instance and namespace.
      if (__DEV__ && !pc && !idle.has(n)) {
        const q = (s: State) =>
          (!load || (!cnt[n] && !dec.has(n) && !s.ld.some((x) => x.endsWith(K + n)))) &&
          !chain(l).some((x) => s.c[n]?.[x[0]] || bad.has(x[0] + K + n));
        if (q(s)) {
          idle.add(n);
          setTimeout(() =>
            dead || !q(S)
              ? idle.delete(n)
              : console.warn(
                  `[${reporter()}] "${key}" reads namespace "${n}", which has no catalog for "${l}" and which nothing loads: ` +
                    (load
                      ? `hold it with useI18n(${JSON.stringify(n)}) in a component, call i18n.load(${JSON.stringify(n)}), or add it to the \`namespaces\` option`
                      : // A Next.js browser instance is made from the page's payload, never
                        // from `messages`: the page hands the namespace over, or a loader loads it.
                        reporter() == "@comvi/next"
                        ? `no loader is configured in the browser — render the page in <I18nProvider i18n={i18n}> with the result of getI18n({ ns: ${JSON.stringify(n)} }), or set a \`loader\` in <I18nClientOptions>`
                        : `no loader is configured — add its catalog to the \`messages\` or \`catalogs\` option`),
                ),
          );
        }
      }
      // Missing: no message, a catalog of the namespace in place for the
      // read's chain (a per-call `{ locale }`/`{ ns }` included), and every pair of that chain
      // SETTLED — in place or failed (the negative cache), and no load of it in flight: a
      // request has priority (a catalog `add()`ed meanwhile, a retry of a failure). With a
      // loader, a pair never requested or still loading is unknown: no report
      // (an unconfirmed error is not reported; one nobody ever requests never is). Without a
      // loader the catalogs in place are the complete set. No catalog of the chain at all is
      // the development warning above (a failed load is `load_failed`). Reported at the read,
      // never replayed. With no reporter to call (production without `onError`:
      // `defaultOnError` is silent there) nothing is checked or built: a missing key costs the
      // lookup only.
      if (h != noop && known(s, n, ch)) diag({ code: "missing_key", key, locale: l, ns: n }, 1);
      // A missing key is marked too: the translator clicks keys no catalog has.
      r = o.missing ? o.missing(key, l, n) : key;
    }
    // The marking hook of an editor session; `{ markers: false }` is checked
    // BEFORE it, so the hook never sees the call's options. A destroyed instance marks
    // nothing (protocol 2 `afterDestroy`).
    return s.mk && x !== false && !dead ? s.mk(r, key, n) : r;
  };

  /**
   * Forgets flight `f` of key `k` and publishes (with `c`, the catalogs it brought). Only that
   * flight: a newer request of the same pair stays. With `a`, its controller, the flight is
   * aborted once it has left `fl` and the state, so its abort listeners see neither.
   */
  const drop = (k: string, f: Flight, c?: Store, a?: AbortController) => {
    if (fl.get(k) == f) {
      fl.delete(k);
      rd = 0;
      pub(S.locale, c, a);
    }
  };

  /**
   * The flight of (l, n), started unless the pair is in place or failed before (not
   * published here). `p`: `l` is a parent in `p`'s chain (`pt` of `pt-BR`), so its failure
   * is reported only when `p`'s own load of `n` fails too — a regional catalog published
   * without its parent is not a failure. The role is the LATEST caller's, re-bound on every
   * call: a flight started for one locale and reused by a switch to another (`pt` for
   * `pt-BR`, then for `pt-PT` or `pt` itself) reports for the locale the instance is going to.
   */
  const get = (l: string, n: string, p?: string | 0 | false): Promise<unknown> | void => {
    const k = l + K + n;
    let f = fl.get(k);
    if (!f && load && !dead && !S.c[n]?.[l] && !bad.has(k)) {
      const a = new AbortController();
      const no = () => a.signal.aborted;
      let y!: (m: CatalogInput) => void;
      let x!: (e: unknown) => void;
      fl.set(
        k,
        (f = [
          // Settles on abort even when the loader ignores its signal or sets its `onabort`.
          new Promise<CatalogInput>((u, v) => {
            y = u;
            a.signal.addEventListener("abort", (x = v));
          })
            // Under what `add()` put in the pair meanwhile: a saved edit survives.
            // An array is no catalog: it fails as `null` does.
            .then((m) => no() || drop(k, f!, ing(S.c, l, Array.isArray(m) ? null! : m, n, 1)))
            // Also takes what layering a value that is not a catalog throws.
            // A parent's failure waits for `p`'s own load of `n` and is reported only if
            // that failed too. Reported before it is recorded: a `load(ns)` from `onError` clears
            // the failures of `n` and joins this flight, which then records its own failure.
            .catch(
              (e, c = f![2] && f![2] + K + n, r = () => err("load_failed", l, n, undefined, e)) =>
                no() ||
                (c ? (fl.get(c)?.[0] || R).then(() => bad.has(c) && r()) : r(),
                bad.set(k, e),
                drop(k, f!)),
            ),
          a,
        ]),
      );
      rd = 0;
      // Registered first: what the loader does synchronously finds a whole flight.
      try {
        Promise.resolve(load(l, n, a.signal)).then(y, x);
      } catch (e) {
        x(e);
      }
    }
    return f && ((f[2] = p), f[0]);
  };

  /**
   * Starts what `l`'s chain needs for `nss`, publishing ONE "loading" state for all the
   * flights it started; the flights to wait for.
   */
  const ensure = (l: string, nss: Iterable<string>, g?: unknown) => {
    const n = fl.size;
    const ch = chain(l);
    const ps = ch
      .flatMap(([k], i) => [...nss].map((x) => get(k, x, i && i < ch.o && l)))
      .filter(Boolean);
    // `g`: a namespace needed for the first time — a published change even when nothing
    // starts loading (protocol 2: `state().ns` lists it).
    if (!dead && (g || fl.size > n)) pub();
    return ps;
  };

  /**
   * Clears the failures whose `i`-th key part (0 locale, 1 namespace) is `v`, but a pair `p` (a
   * handover's current payload) carries as `null`.
   */
  const retry = (
    i: number,
    v: string,
    p?: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  ) =>
    bad.forEach(
      (_, k, _m, x = k.split(K)) => x[i] == v && p?.[x[1]]?.[x[0]] !== null && bad.delete(k),
    );

  /**
   * Loads what the current chain lacks of `n` (failed pairs stay failed); with `x` (`load()`)
   * resolves with the failure by the rule of `load()`, for `l`, the locale on screen at the
   * call (a switch meanwhile changes nothing). `n` is needed from now on (`handover()` hands it over);
   * the first time, in the one publish of `ensure()`. `y`: a consumer's hold, counted BEFORE
   * anything publishes — a subscriber that switches the locale in that publish sees `n` in
   * the active set.
   */
  const use = (n: string, x?: unknown, y = 0, l = S.locale): Promise<Error | undefined> => {
    const g = !(n in cnt);
    cnt[n] = (cnt[n] | 0) + y;
    return dead
      ? R
      : Promise.all(ensure(l, [n], g)).then(() => (x && lost(n, l) ? fv(l, n) : undefined));
  };

  const lost = (n: string, l: string, ch = chain(l)) =>
    bad.has(l + K + n) && !ch.slice(0, ch.o).some((x) => S.c[n]?.[x[0]]);

  /**
   * `setLocale()`; with `p` (a binding's handover, `Core.L`: its current payload's catalogs) a
   * pair `p` carries as `null` is the server's result: not retried, and no reason to stay.
   */
  const sw = (
    l: string,
    p?: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  ): Promise<Error | undefined> => {
    if (dead) return R;
    // Production names the tag only (the report says `invalid_locale`).
    if (!valid(l))
      return Promise.resolve(RangeError(__DEV__ ? `[${reporter()}] invalid locale "${l}"` : l));
    // The last call is decided here, whenever its body runs.
    const my = ++seq;
    // The state this call's new target was not told in yet: where no abort, load or landing
    // publishes before the switch waits or ends, a publish of its own does (`Core.t`, `near`
    // changed). Not for the same target again: a subscriber may ask for it every time.
    const was = to != l && S;
    to = l;
    const ch = chain(l);
    // The active set at the call: what this switch waits for (never rebuilt meanwhile).
    const ns = act();
    /**
     * Aborts the loads of locales outside the chain of `to` (`l`, or the locale kept once `l`
     * failed). A drop runs user code, which may call `setLocale()`: from then on this call is
     * stale and leaves the rest to the newer one.
     */
    const prune = () =>
      fl.forEach(
        (f, k) =>
          my != seq || chain(to).some((x) => x[0] == k.split(K)[0]) || drop(k, f, undefined, f[1]),
      );
    // Every step of a switch that runs user code is checked against `seq` after it: a stale
    // call leaves the flights, the failure cache and the locale to the newer one. `destroy()`
    // moves `seq` too, for good (this method returns before `++seq` once dead).
    const go = (): unknown => {
      if (my == seq) {
        // Also what a load(ns) started while this switch was pending needs (re-checked
        // until nothing is left to load).
        const ps = ensure(l, ns);
        if (ps.length) {
          if (was == S) pub();
          return Promise.all(ps).then(go);
        }
        // Decided, landed or failed: a hold loads for the locale on screen again (`Core.g`).
        c.g &= 1;
        // Partial failure switches: a namespace is missing only when the target
        // itself failed AND no catalog of its own chain (`de-AT` → `de`) is in place. The
        // locale kept on screen gets back what this switch's start aborted. Stale after that
        // recovery's publish: it resolves, like any superseded call.
        // A handover's switch lands where the server rendered, through the fallbacks its CURRENT
        // payload brought: a pair it carries as `null` is the server's result, not a reason to
        // stay. A failure from anywhere else (the browser, an earlier payload) still is.
        if (ns.length && ns.every((n) => lost(n, l, ch) && p?.[n]?.[l] !== null)) {
          // Published though nothing starts: a namespace that was `near` is not any more, and a
          // server render that waits for the switch may have no other news (`fl`: a load that
          // never answers holds `ready`).
          // The error is read first: a subscriber's `load()` forgets the failure.
          const e = fv(l, ns[0]);
          const z = fl.size || act().some((n) => near(S, n));
          ensure((to = S.locale), act(), z);
          // A hold may have started loads for `l` that this switch did not wait for (`Core.h`).
          prune();
          return my == seq ? e : undefined;
        }
        // Loads of the old locale a load(ns) started meanwhile are obsolete now.
        prune();
        // A subscriber told of that cleanup, or of this publish, may have switched again:
        // the newer call wins, and a stale call starts nothing.
        if (my == seq && (was == S || l != S.locale)) pub(l);
        // The active set NOW reacts to the new locale: a consumer that appeared while this
        // switch was pending (it loaded for the locale on screen) gets `l`'s catalog.
        if (my == seq) ensure(l, act());
      }
    };
    // Nothing to load: the switch happens inside this call.
    return new Promise((y) => {
      // The target's own failures are asked for again (but the handover payload's `null`s): those
      // of the locale on screen before the cleanup publishes, or a switch back to it would say
      // "unavailable" there, and a server render waiting for its text would end with the keys.
      if (l == S.locale) retry(0, l, p);
      prune();
      if (my == seq) retry(0, l, p);
      y(go() as Error | undefined);
    });
  };

  const i18n: I18n = {
    get locale() {
      return S.locale;
    },
    get dir() {
      return S.dir;
    },
    get ready() {
      return fl.size ? rd || (rd = Promise.all([...fl.values()].map((f) => f[0])).then(noop)) : R;
    },
    // Fast path: a message already compiled in the primary record (default
    // namespace at the locale), called without per-call options. An empty
    // string is untranslated and takes the full path (the fallback chain). `f` is a local, never
    // an argument: `keys.map(i18n.t)` passes an index and the array after the key.
    t: ((key: string, p?: Params, f?: Compiled) =>
      (f = S.pr?.[key]) && !(p && (p.ns || p.locale))
        ? render(f, p, S.tg, env)
        : tr(S, key, p)) as I18n["t"],
    ns: ((n: string) => (key: string, p?: Params) => tr(S, key, p, n)) as I18n["ns"],
    setLocale: (l) => sw(l),
    load(n) {
      // The namespace's failed loads are asked for again (an explicit retry).
      retry(1, n);
      return use(n, 1);
    },
    add(l, m, n: string = D) {
      // A load of the same pair in flight goes on: when it lands its catalog
      // goes UNDER these messages, so they win and nothing the editor saved is lost.
      if (!dead) {
        const c = ing(S.c, l, m, n, 0, 1);
        // Nothing changed (the slot already holds `m`, or an invalid locale): no publish.
        if (c != S.c) pub(S.locale, c);
      }
    },
    has: (key, q) => has(() => S, key, q),
    on(f) {
      // Development only: the 0.7 `on(event, fn)` passes a name where 0.8 takes the listener.
      if (__DEV__ && typeof f != "function")
        throw TypeError(`[${reporter()}] on() takes a listener function, got ${typeof f}`);
      subs.add(f);
      return () => void subs.delete(f);
    },
    rev: () => S.rev,
    destroy() {
      if (!dead) {
        dead = ++seq;
        // No switch is pending any more.
        to = S.locale;
        // Detached first, as in a switch: abort listeners find no flight in the state or in
        // `ready`, the shared resolved promise from now on. Nobody is told: it is the end.
        const a = [...fl.values()];
        fl.clear();
        rd = 0;
        subs.clear();
        if (a[0]) pub();
        a.forEach((f) => f[1].abort());
        // Every teardown runs, last plugin first, even when one throws.
        downs.reverse().forEach(safe);
      }
    },
    // LAST, after every static member: V8 builds the members before the first
    // computed key from the literal's boilerplate, one shape shared by every instance. Put
    // first, a computed key makes V8 define every member at runtime, and the getters (fresh
    // closures) give each instance a hidden class of its own: construction gets slower, and
    // a call site that sees many instances (a server's one per request) goes megamorphic.
    [VER]: __VERSION__,
  };

  const c: Core = {
    s: () => S,
    tr,
    has: (s, n) => (k, q) =>
      has((s as () => State).call ? (s as () => State) : () => s as State, k, q, n),
    ch: chain,
    o,
    k: cnt,
    b: bad,
    h: (n, a = 1) => {
      if (__DEV__) dec.delete(n);
      // Until a plugin's switch decides (`g`), `S.locale` is the option the instance is leaving:
      // its catalog would be a wasted download.
      void use(n, 0, 1, c.g > 1 ? to : S.locale);
      // Once: a second call of the same release changes nothing.
      return () => void (a && ((a = 0), cnt[n]--));
    },
    w: coming,
    r: usable,
    g: 3,
    t: () => to != S.locale,
    f: (l, n, m, k = l + K + n) => {
      if (dead || !valid(l)) return;
      // A load of the pair in flight: the server's state wins, its late answer is aborted.
      const g = fl.get(k);
      if (g) drop(k, g, undefined, g[1]);
      const x = S.c[n];
      const y = x?.[l];
      if (m) {
        const z = whole(y, fm(l, m, n));
        bad.delete(k);
        // The slot already holds exactly these messages: nothing changes, nothing re-arms.
        if (z != y) {
          arm(l, n);
          pub(S.locale, N(S.c, { [n]: N(x, { [l]: z }) }));
        }
      } else if (y || !bad.has(k)) {
        // A slot that leaves re-arms what it answered; a pair that only becomes failed does not.
        if (y) arm(l, n);
        bad.set(k, ((cnt[n] |= 0), sf(l, n)));
        const z = N(x);
        delete z[l];
        pub(S.locale, N(S.c, { [n]: z }));
      }
    },
    L: sw,
    n: (l, n, m) => fm(l, m, n),
  };
  if (__DEV__) c.p = (n) => void (cnt[n] || dec.add(n));
  CORE.set(i18n, c);

  // The marking hook's setter, for `devtools()` only.
  MS.set(i18n, (f) => {
    mf = f;
    pub();
  });
  // Development, in a browser: where the script a dev server serves (typegen's `hot.ts`) finds the
  // instances of the page, to put a saved catalog in place. `s`: the slots, the failed pairs. Only
  // the instance itself (its teardown) holds the entry, so the list keeps no instance alive.
  if (
    __DEV__ &&
    typeof window != "undefined" &&
    typeof document != "undefined" &&
    typeof WeakRef != "undefined"
  ) {
    const l = ((window as { __COMVI_DEV__?: Set<WeakRef<object>> }).__COMVI_DEV__ ||= new Set());
    const e = { v: 1, i: i18n, s: () => ({ c: S.c, b: [...bad.keys()] }) };
    const r = new WeakRef(e);
    // An instance collected without `destroy()` leaves its reference behind.
    for (const o of l) if (!o.deref()) l.delete(o);
    l.add(r);
    downs.push(() => {
      e.v = 0;
      l.delete(r);
    });
  }
  for (const p of o.plugins || [])
    try {
      downs.push(p.setup(i18n));
      // Development only: a promise is no teardown (`destroy()` would skip it silently). A
      // function with a `then` (a callable mock) is a teardown. `in` reads no `then` getter.
      const r: unknown = __DEV__ && downs[downs.length - 1];
      if (__DEV__ && typeof r == "object" && r && "then" in r) {
        // Observed, so a rejection later is not a second, unhandled error after this one;
        // assimilated into a fresh native promise, so a `then` that is no function, that
        // throws, or a promise without its own `catch` cannot hide the error below.
        new Promise((res) => res(r)).catch(() => {});
        throw TypeError(
          `[${reporter()}] plugin "${p.name}": setup() returned a promise; it must return the teardown function (or nothing) synchronously`,
        );
      }
    } catch (e) {
      // Transactional: what the earlier plugins set up is torn down before the throw.
      i18n.destroy();
      throw e;
    }
  // A plugin may have switched the locale already, which loaded what that needs; without a
  // loader nothing can start.
  if (!seq) {
    c.g = 0;
    if (load) ensure(S.locale, act());
  } else if (fl.size) {
    // That switch still loading holds the first paint (`Core.g`) until its loads settle (it
    // decides before `ready` resolves): one more publish then tells the gate. A destroyed
    // instance only clears it, so a provider given it later renders its children.
    void i18n.ready.then(() => ((c.g = 0), dead || pub()));
  } else c.g = 0;
  return i18n;
};
