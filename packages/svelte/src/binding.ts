/**
 * The Svelte binding over the 0.8 core (mirrors `@comvi/react` and
 * `@comvi/vue`).
 *
 * - `useI18n(ns)` holds its namespace from mount to destroy, never during init; on a
 *   server it holds at once, per request (nothing is destroyed there: the instance dies with the
 *   request). A server render is synchronous, so a route loads with `i18n.load(ns)` first.
 * - The state members are getters over the instance's cell: read them through the object
 *   (`i18n.locale`), as `page` of `$app/state`; destructured in a `<script>`, one is read once.
 * - `t` is text only (a snippet needs `{@render}`, so rich text is `<T>`'s).
 * - `useI18n(ns).T` is `<T>` with its namespace: one wrapper per namespace, which forwards the
 *   props through a Proxy so a param stays reactive (a getter of the parent's) on the client.
 */
import { BROWSER, DEV } from "esm-env";
import {
  onMount,
  type Component,
  type ComponentConstructorOptions,
  type ComponentInternals,
  type Snippet,
  type SvelteComponent,
} from "svelte";
import type { Catalogs, I18n, KeysOf, NsArg, ParamsFor, Tag } from "@comvi/core";
import {
  core,
  N,
  type BareCall,
  type HookUndefined,
  type HookNs,
  type NotAKey,
  type Args,
  type NsOf,
  type TComponentFor,
  type UntypedT,
  named,
  reporter,
} from "@comvi/core/internal";
import { use } from "./context.svelte.js";
import TComponentImpl from "./T.svelte";

// Every report (the core's too) names the package the app installed.
/** This binding: its own errors name it (or the adapter built on it). */
const B = "@comvi/svelte";
reporter(B);

declare module "@comvi/core" {
  /**
   * What a tag handler of a generated catalog (`{ link: Tag }`) receives: the tag's children
   * as ONE value: their text when they are all text. `t()` takes no generated rich key.
   */
  interface TagChildren {
    svelte: Children;
  }
}

/** A tag's children: text, or the list of its parts (a `<T>` tag holding rendered tags). */
export type Children = string | readonly unknown[];

/**
 * What a plain `{x}` prints as text (`String(value)`), or a list of them. A plain `{x}` is
 * always text: markup comes only from tags.
 */
type Text = string | number | bigint | boolean | Date | null | undefined;

/**
 * Params of a message in a project with no generated catalogs: a value printed as text or a
 * tag handler, as `t()` takes them. The handler member gives an inline `(children) => …` its
 * argument type. `t()` is text, so its handler gets the tag's text: a method signature lets one
 * annotated `(c: string) => …` stay a handler. `<T>` takes snippets, not handlers.
 */
export type UntypedParams<C = never> = Record<
  string,
  Text | readonly Text[] | { tag(children: Children): unknown }["tag"] | C
>;

/**
 * What renders a tag through `components`: an HTML tag name (`"strong"`), a Svelte
 * component, or `{ component, props }` for one that needs props of its own (`{ component: "a",
 * props: { href: "/terms" } }`); the tag's content is its `children` snippet.
 */
export type TagComponent =
  | string
  | Component<any>
  | { component: string | Component<any>; props?: Readonly<Record<string, unknown>> };

/**
 * A snippet of a tag's name inside `<T>` (`{#snippet link(children)}`). `children` is the text
 * of the tag's content: nested markup is flattened and development warns; render such a tag
 * through `components` to keep it.
 */
export type TagSnippet = Snippet<[children: string]>;

type TagMap = Readonly<Record<string, TagComponent>>;

/**
 * `UntypedParams` for `<T>`: a value printed as text or a snippet of a tag's name, plus the
 * `components` map. `<T>` takes no handler: a function prop is a snippet.
 */
type TParams = Record<string, Text | readonly Text[] | TagSnippet | TagMap>;

/** The core's typed `<T>` signature: only its props are taken from it, never its call. */
declare const _typed: TComponentFor<void, 1, TagMap>;

type Key<N extends NsOf> = KeysOf[N] | NotAKey;
/**
 * The props of key K of namespace N, as the core types them for `<T>` (`i18nKey` and `ns` outside
 * the mapping, so the key and the namespace are still inferred).
 */
type PropsOf<K extends Key<N>, N extends NsOf> = { i18nKey: K; ns?: N } & {
  [P in keyof Parameters<typeof _typed<K, N>>[0]]: OrSnippet<Parameters<typeof _typed<K, N>>[0][P]>;
};
/**
 * The props of a bound `<T>` (`useI18n(ns).T`): the core's for key K of N without its `ns` (which
 * a project with no `default` requires of the exported `<T>`), and `ns` refused.
 */
type BoundPropsOf<K extends Key<N>, N extends NsOf> = { i18nKey: K; ns?: never } & {
  [P in keyof Parameters<typeof _typed<K, N>>[0] as P extends "ns" ? never : P]: OrSnippet<
    Parameters<typeof _typed<K, N>>[0][P]
  >;
};
/** K as the core types it for N: a key of N, else the typo marker (one key: one member). */
type KeyIn<K, N extends NsOf> = K extends Key<N> ? K : NotAKey;
/**
 * The props of `<T>` in a project whose catalogs declare no `default`: `ns` required, a key with
 * no `ns` (`N` is `never`) errs naming what to do.
 */
type NsPropsOf<K, N extends NsOf> = { i18nKey: K; ns: N } & {
  [P in keyof Parameters<typeof _typed<KeyIn<K, N>, N>>[0]]: OrSnippet<
    Parameters<typeof _typed<KeyIn<K, N>, N>>[0][P]
  >;
};
/** One namespace, not a union of them. */
type One<NS> = (NS extends unknown ? (x: NS) => void : never) extends (x: infer I) => void
  ? [NS] extends [I]
    ? true
    : false
  : false;
/** The keys of `M` (per namespace) that every namespace of union NS has. */
type KeysIn<NS, M extends Record<NsOf, unknown>> = (
  NS extends NsOf ? (x: { k: M[NS] }) => void : never
) extends (x: infer I) => void
  ? I extends { k: unknown }
    ? I["k"]
    : never
  : never;
/** A tag param of a generated key in `<T>`: a snippet of the tag's name, never a handler. */
type OrSnippet<V> = Tag extends V ? Exclude<V, Tag> | TagSnippet : V;

/**
 * The keys of each namespace whose message has no tag (no `Tag` param, the core's `OutOf`
 * test): the keys `t()` takes. A mapped type, as the core's `KeysOf`: resolved once per
 * namespace and program, not per call.
 */
type TextKeysOf = {
  [N in NsOf]: {
    [K in KeysOf[N]]: Tag extends Catalogs[N][K][keyof Catalogs[N][K]] ? never : K;
  }[KeysOf[N]];
};

/**
 * The core's typed `t()` without its rich keys: a key whose message has tags is a type error,
 * and its rich text is `<T>`'s. Same params, same typo guard, `{ ns }` switches the namespace;
 * the result is always a string.
 */
type TextT<NS extends NsOf> = <K extends TextKeysOf[N] | NotAKey, N extends NsOf = NS>(
  key: K,
  ...args: Args<N, ParamsFor<N, K>>
) => string;

/**
 * {@link TextT} for a union of namespaces (`useI18n(props.ns)` with `ns?: "shop"`, which reads
 * `default` or `shop`): a text key every one of them has, its params the intersection over them.
 */
type CommonTextT<NS extends NsOf> = <
  K extends KeysIn<N, TextKeysOf> | NotAKey,
  N extends NsOf = NS,
>(
  key: K,
  ...args: Args<N, ParamsFor<N, KeyIn<K, N>>>
) => string;

/**
 * `t()` of a project whose catalogs declare no `default` namespace, as the core's own without
 * rich keys: a call names its namespace, `t("title", { ns: "shop" })`, `ns` required; with no
 * `ns` the key errs, its parameter type saying what to do.
 */
type NsTextT = <
  K extends
    | TextKeysOf[N]
    | NotAKey
    | ([N] extends [never]
        ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
        : never),
  N extends NsOf = never,
>(
  key: K,
  ...args: [N] extends [never]
    ? [params?: Record<string, unknown>]
    : [params: ParamsFor<N, KeyIn<K, N>> & { ns: N; locale?: string; markers?: boolean }]
) => string;

/**
 * `<T i18nKey ns? locale? markers? components? {...params}>`: typed by the generated catalogs
 * when declared, in a template by svelte-check: the key, the namespace and the key's params. Typed
 * as svelte-package types a generic `.svelte` component: svelte-check reads the construct
 * signature, which infers the key; the call is Svelte 5's `(internals, props)`. A script mounts
 * it with `mount(T, { target, props })`, which checks the key against every namespace's keys
 * only; `new T()` is not Svelte 5.
 */
export type TComponent = [NsOf] extends [never]
  ? Component<
      {
        i18nKey: string;
        ns?: string;
        locale?: string;
        markers?: boolean;
        components?: TagMap;
      } & TParams
    >
  : "default" extends NsOf
    ? {
        new <K extends Key<N>, N extends NsOf = "default" & NsOf>(
          options: ComponentConstructorOptions<PropsOf<K, N>>,
        ): SvelteComponent<PropsOf<K, N>>;
        <K extends Key<N>, N extends NsOf = "default" & NsOf>(
          internals: ComponentInternals,
          props: PropsOf<K, N>,
        ): {};
      }
    : // No `default` declared: `ns` required, in the call and the construct signature alike.
      {
        new <
          K extends
            | Key<N>
            | ([N] extends [never]
                ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
                : never),
          N extends NsOf = never,
        >(
          options: ComponentConstructorOptions<NsPropsOf<K, N>>,
        ): SvelteComponent<NsPropsOf<K, N>>;
        <
          K extends
            | Key<N>
            | ([N] extends [never]
                ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
                : never),
          N extends NsOf = never,
        >(
          internals: ComponentInternals,
          props: NsPropsOf<K, N>,
        ): {};
      };

/** `<T>` bound to namespace NS (from `useI18n(ns)`): typed by that namespace's keys. */
export type BoundT<NS extends string = "default"> = [NsOf] extends [never]
  ? Component<
      {
        i18nKey: string;
        locale?: string;
        markers?: boolean;
        ns?: never;
        components?: TagMap;
      } & TParams
    >
  : [NS] extends [NsOf]
    ? One<NS> extends true
      ? {
          new <K extends Key<NS & NsOf>>(
            options: ComponentConstructorOptions<BoundPropsOf<K, NS & NsOf>>,
          ): SvelteComponent<BoundPropsOf<K, NS & NsOf>>;
          <K extends Key<NS & NsOf>>(
            internals: ComponentInternals,
            props: BoundPropsOf<K, NS & NsOf>,
          ): {};
        }
      : // A union NS (an argument that may be `undefined`): a key every member has.
        {
          new <K extends KeysIn<NS, KeysOf> | NotAKey>(
            options: ComponentConstructorOptions<BoundPropsOf<KeyIn<K, NS & NsOf>, NS & NsOf>>,
          ): SvelteComponent<BoundPropsOf<KeyIn<K, NS & NsOf>, NS & NsOf>>;
          <K extends KeysIn<NS, KeysOf> | NotAKey>(
            internals: ComponentInternals,
            props: BoundPropsOf<KeyIn<K, NS & NsOf>, NS & NsOf>,
          ): {};
        }
    : never;

/** What `useI18n(ns)` returns. Read the state members through the object: they are getters. */
export interface UseI18n<NS extends string = "default"> {
  /**
   * `t()` against the instance's state; a template or a `$derived` calling it re-runs on a
   * new state. Always a string. Rich text is `<T>`'s: with generated catalogs a key whose
   * message has tags is a type error here; without them a tag handler's output joins into it.
   */
  readonly t: [NsOf] extends [never]
    ? UntypedT<never, UntypedParams>
    : [NS] extends [NsOf]
      ? One<NS> extends true
        ? TextT<NS & NsOf>
        : CommonTextT<NS & NsOf>
      : [NS] extends ["default"]
        ? NsTextT
        : never;
  /** `<T>` bound to this namespace; the same component for every caller. */
  readonly T: BoundT<NS>;
  /** The locale on screen. */
  readonly locale: string;
  readonly dir: "ltr" | "rtl";
  /**
   * `useI18n(ns)`: a catalog of `ns` is usable for the locale on screen: its own, a parent's or an
   * allowed fallback locale's. Keys are not promised: a key a catalog lacks is a plain missing
   * key. Not the same as the `i18n.ready` promise.
   * `useI18n()` (or `undefined`): true when this holds for `default` (the namespace its `t`
   * reads) AND every namespace of the `namespaces` option — not for `default` alone, so
   * `useI18n()` and `useI18n("default")` differ when the option names others. A usable catalog,
   * not every key. `isReady` and `isLoading` are never both true, so a positive test of either
   * can come first; `!isReady` alone is not "unavailable": it is true while loading too. Both
   * `false` means the text is unavailable and nothing is loading (a failed load, or no loader),
   * not necessarily an error: render the component's fallback content.
   */
  readonly isReady: boolean;
  /**
   * `!isReady && isFetching`: no usable catalog yet and one is loading, so render a placeholder
   * (`{#if r.isLoading}<Skeleton />{:else}…`). True at a first load, again at a retry through
   * `i18n.load(ns)`, and during a switch when no usable catalog is on screen; `false` during a
   * switch beside usable text, which stays on screen.
   */
  readonly isLoading: boolean;
  /**
   * `useI18n(ns)`: a catalog of `ns` is loading, for any locale, or will load when the component
   * holds the namespace at mount. `false` once a load failed with nothing in flight: with no
   * usable catalog that is the "unavailable" state (`isReady` false too). For a busy indicator
   * beside the text, or to wait before rendering (`if (r.isFetching) await i18n.load(ns)`); the
   * placeholder branch is `isLoading`.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option; a namespace outside them changes nothing.
   */
  readonly isFetching: boolean;
  /**
   * `useI18n(ns)`: text of `ns` renders, but from a fallback locale's catalog alone: no
   * catalog of the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in
   * place — it failed to load, does not exist, or is still loading.
   * `isFallback && !isFetching`: it failed or does not exist, and, when a loader is
   * configured, `i18n.load(ns)` retries.
   * `false` when nothing is usable (`isReady` is `false` then), when a parent's catalog is in,
   * with no fallback locale, and when the fallback locale is the locale or one of its parents.
   * Per catalog, not per key: an own catalog that lacks a key still falls back for that key,
   * with `isFallback` false.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option, each on its own: it can be true while another of them has no usable
   * catalog yet (`isReady` false, `isLoading` true while that one loads).
   */
  readonly isFallback: boolean;
  /**
   * The instance's `setLocale()`: resolves `undefined`, or an `Error` (the old locale stays)
   * when this is still the latest valid call and the locale's catalogs failed in every namespace it
   * awaited, with no catalog for the locale or its parents in any of them; a `RangeError` for an
   * invalid locale tag. A call overtaken by a later `setLocale()` resolves `undefined`. With no
   * loader nothing fails.
   */
  readonly setLocale: (locale: string) => Promise<Error | undefined>;
  /**
   * `i18n.has()` in this hook's namespace unless `ns` names another. `has(key)` agrees with
   * what `t` renders; `fallback: false` checks the exact locale only.
   */
  readonly has: I18n["has"];
  readonly i18n: I18n;
}

/**
 * Development, on the server: the core is its production build, so its reports and checks are
 * off. Vite leaves a package it does not process to Node, without the `development` condition;
 * say once how to have it processed.
 */
let warnedProd = false;
const prodCore = () => {
  if (warnedProd) return;
  warnedProd = true;
  console.warn(
    `[${named(B)}] the dev server loaded the production build of @comvi/core, so missing_key, load_failed and the other development reports and checks are off on the server: add \`ssr: { noExternal: [/^@comvi\\//] }\` to vite.config, or on Vite 6 or later the comviTypes() plugin of @comvi/vite-plugin`,
  );
};

/** `<T>` bound per namespace, prototype-free: a namespace called `constructor` gets its own. */
const Ts = N<Component<any>>();

/** Development: (key, ns, bound namespace) triples an `ns` prop on a bound `<T>` was warned of. */
const boundWarned = /* @__PURE__ */ new Set<string>();
/** Development: an `ns` prop on the `<T>` of `useI18n(n)` is overridden by `n`; say so once. */
const boundNs = (n: string, key: unknown, ns: unknown) => {
  const k = `${key}\0${ns}\0${n}`;
  if (ns === undefined || boundWarned.has(k)) return;
  boundWarned.add(k);
  console.warn(
    `[${named(B)}] ns="${ns}" on the bound <T> of useI18n("${n}") is ignored: it reads "${n}". To read "${ns}", use the exported <T> or useI18n("${ns}")`,
  );
};

/**
 * The i18n of the nearest `setI18n`. `ns` (default `default`) is the namespace of `t` and `T`,
 * and of the three flags when given: with no `ns` they read `default` and every
 * namespace of the `namespaces` option, so `useI18n()` is not `useI18n("default")` there.
 * The component holds it from mount to destroy: while held it loads for the locale on screen and
 * for every locale `setLocale()` switches to; with no consumer left it stays cached but a
 * switch does not load it. A failed load of it is not asked again by a remount: `i18n.load(ns)`
 * retries.
 */
export const useI18n: {
  // No namespace: `default`. A bare call errs where the generated catalogs declare no `default`.
  (this: BareCall<'no default namespace: call useI18n("<namespace>")'>): UseI18n;
  // A declared namespace (`undefined` reads `default`): the type argument is the value's own, so
  // it cannot promise another namespace than the one read. A wrapper forwards a namespace typed
  // `N extends NsArg<string>`.
  <A extends NsArg<string> | HookUndefined>(
    ...ns: [NsOf] extends [never] ? [ns?: A] : [ns: A]
  ): UseI18n<HookNs<A>>;
} = <NS extends string = "default">(ns?: NsArg<NS>): UseI18n<NS> => {
  const c = use();
  const i = c.i;
  const x = core(i);
  const n = ns || "default";
  // Development: until the mount, reads of `n` are not idle ones.
  // Only the core's development build defines `p`: a development binding may run on the
  // production core (a dev server that processes the binding and leaves the core external).
  if (DEV) {
    if (x.p) x.p(n);
    else if (!BROWSER) prodCore();
  }
  // Once released, `isFetching` is a load in flight only: no hold of this one will load `n`, so a
  // result kept after the destroy is not loading forever.
  let u = 0;
  // The flags' namespaces: `ns`, or with no argument `default` (what its `t` reads) and the
  // `namespaces` option's (duplicates change nothing in `every` / `some`).
  const a = [n, ...((ns === undefined && x.o.namespaces) || [])];
  if (BROWSER)
    onMount(() => {
      const r = x.h(n);
      return () => ((u = 1), r());
    });
  else x.h(n);
  return {
    t: ((k: string, p?: never) =>
      ([] as unknown[]).concat(x.tr(c.s, k, p, n, text)).join("")) as UseI18n<NS>["t"],
    T: (Ts[n] ||= ((a: unknown, p: Record<string | symbol, unknown>) => {
      if (DEV) boundNs(n, p.i18nKey, p.ns);
      (TComponentImpl as (a: unknown, p: object) => void)(
        a,
        new Proxy(p, { get: (o, k) => (k == "ns" ? n : o[k]) }),
      );
    }) as never) as BoundT<NS>,
    get locale() {
      return c.s.locale;
    },
    get dir() {
      return c.s.dir;
    },
    // Until the hold at mount, what the hold will load is loading already: no frame that says
    // "unavailable", no `missing_key`.
    get isReady() {
      return a.every((m) => x.r(c.s, m));
    },
    get isLoading() {
      return !this.isReady && this.isFetching;
    },
    get isFetching() {
      return a.some((m) => x.w(c.s, m, u));
    },
    get isFallback() {
      return a.some((m) => x.r(c.s, m) > 1);
    },
    setLocale: i.setLocale,
    has: x.has(() => c.s, n),
    i18n: i,
  };
};

/** The core's joiner for `t`: a tag handler gets its children as text. */
const text = (r: unknown[]) => r.join("");
