/**
 * The typed `t()` signature.
 *
 * Typegen augments `Catalogs` with one interface member per namespace:
 *
 *   declare module "@comvi/core" { interface Catalogs { default: {
 *     "cart.items": { count: number };
 *     "hello":      { name: string | number };
 *     "terms":      { link: Tag };                                // a Tag-typed param marks the key as rich
 *     "title":      never;                                        // no params
 *   } } }
 *
 * Gates (CI) count work, never milliseconds: `pnpm check:types-bench` (tsc: instantiations
 * per extra call, union inputs, a key typo costing no more than a correct call, `<T>`
 * elements (valid and misspelt) costing no more than the program without them, 5k → 20k
 * scaling ≤ 1.5×, memory) and `pnpm check:types-ide` (a real tsserver at 5k/20k/50k keys:
 * completions return exactly the namespace's key set, diagnostics after an edit, a typo in
 * `t()` or `<T>`, or a regeneration sit on exactly the expected lines, and each operation's
 * instantiations, union inputs and types created scale ≤ 1.5× from 5k to 50k; peak memory
 * ≤ 400 MB); `pnpm test:types`
 * pins every negative diagnostic of `tests/types/negative.mjs`. Before changing anything
 * here, read the rejected alternatives below — each was measured slower or less precise.
 */

/** Translation catalogs per namespace, augmented by generated declarations. */
export interface Catalogs {}

/**
 * What a tag handler receives as its children, registered by the binding that joins them:
 * `@comvi/react` declares `interface TagChildren { react: ReactNode }`, so a
 * generated `{ link: Tag }` gives an inline `(chunks) => <a>{chunks}</a>` a `ReactNode`
 * argument with no annotation. With no binding registered it is `RichParts`, what the core's
 * own `t()` passes (not `any`, which would let `(children: string) => …` through). One program registers one binding; the type is
 * resolved once per program, never per call.
 */
export interface TagChildren {}

/**
 * A rich-text tag handler: a generated param of this type marks the key rich (`OutOf`).
 * Its argument is the tag's children as the binding delivers them ({@link TagChildren}).
 */
export type Tag = (
  chunks: [keyof TagChildren] extends [never] ? RichParts : TagChildren[keyof TagChildren],
) => unknown;

/** What a rich message renders: strings and whatever the tag handlers returned. */
export type RichParts = readonly unknown[];

/** The declared namespaces. */
export type NsOf = keyof Catalogs;

/**
 * The type of a namespace argument (`useI18n(ns)`, `getI18n({ ns })`) that infers `NS`: `NS`
 * itself without generated catalogs (any name), else `NS` when it is a declared namespace and
 * the declared names when it is not, so a typo errs on the argument, naming the allowed
 * names. A plain `string` is no declared namespace. `NsArg<string>` is the type of a name that
 * infers nothing (the declared names, or any string).
 */
export type NsArg<NS extends string> = [NsOf] extends [never]
  ? NS
  : NS extends NsOf
    ? NS
    : NsOf & string;

/**
 * The namespace argument of `useI18n(ns)` as a rest tuple: optional only while `NS` is
 * `default` (or any `string`, as without generated catalogs), so a namespace type argument
 * cannot be given without the namespace it names (`useI18n<"shop">()` would promise `shop`
 * keys while `t` reads `default`, C3). `NS` is inferred from the optional form only (the
 * required one is behind a deferred index), so `useI18n(undefined)` still infers `default`.
 */
export type NsArgs<NS extends string> = [NS] extends ["default"]
  ? [ns?: NsArg<NS>]
  : string extends NS
    ? [ns?: NsArg<NS>]
    : [ns: [NsArg<NS>][NS extends unknown ? 0 : never]];

/** A namespace name: a declared one with generated catalogs, any string without. */
export type NsKey = [NsOf] extends [never] ? string : NsOf & string;

/**
 * A namespace argument that types nothing else (`i18n.load(ns)`, `add(…, ns)`,
 * `has(key, { ns })`, the `namespaces` option): a literal is checked as by {@link NsArg}, so a
 * typo errs on it, while a `string` (a name from a URL or a route param) passes as it is.
 */
export type NsName<NS extends string> = string extends NS ? string : NsArg<NS>;

declare const notAKey: unique symbol;
/**
 * Marker for "the key could not be inferred" (a typo): params stay loose, only the key errs.
 * Its name shows in the key diagnostic (`… not assignable to parameter of type 'NotAKey |
 * "a" | "b"'`), so it is named for the reader of that line.
 */
type NotAKey = { [notAKey]: true };

type U2I<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;

/**
 * Keys per namespace as a MAPPED type. tsc does not cache `keyof X` for a concrete X,
 * so `keyof Catalogs[N]` in a generic signature rebuilds the key union several times per
 * call — check time linear in catalog size (3.6 s at 20k keys). A property of a resolved
 * mapped type is cached once per program. Do NOT turn this into a conditional alias or a
 * typegen-emitted key union: both bring the O(keys) scan back (measured, S2).
 */
export type KeysOf = { [N in NsOf]: keyof Catalogs[N] };

/**
 * Params of key K in namespace N. A union key gets the INTERSECTION of its members' params.
 *
 * Typo guard: the key's constraint is `KeysOf[N] | NotAKey`. When the key argument
 * is not a key, tsc infers K as the whole constraint, which then CONTAINS `NotAKey`: the
 * params go loose (only the key errs) instead of intersecting 5,000 param objects
 * (≈190 s of tsc at 5k keys). A real key never infers `NotAKey`, so a namespace with ONE
 * key, or a union key that spans every key of a small namespace, keeps its exact params —
 * the earlier guard, `[KeysOf[N]] extends [K]`, could not tell those from a typo.
 */
export type ParamsFor<N extends NsOf, K extends KeysOf[N] | NotAKey> = [NotAKey] extends [K]
  ? NotAKey
  : [Catalogs[N][Exclude<K, NotAKey>]] extends [never]
    ? never
    : U2I<Catalogs[N][Exclude<K, NotAKey>]>;

/**
 * The params argument. Per-call options are written INLINE (no alias), so diagnostics show
 * `{ ns?: "shop" | undefined; locale?: string | undefined; markers?: boolean | undefined }`
 * and never an internal name. `markers: false` keeps an in-context editor session from
 * marking the call's output; `ns`, `locale` and `markers` are reserved names.
 */
export type Args<N, P> = [P] extends [never] // no params; tested FIRST: never extends NotAKey too
  ? [params?: { ns?: N; locale?: string; markers?: boolean }]
  : [P] extends [NotAKey]
    ? [params?: { ns?: NsOf; locale?: string; markers?: boolean } & Record<string, unknown>]
    : {} extends P // every param is optional (a hand-written augmentation)
      ? [params?: P & { ns?: N; locale?: string; markers?: boolean }]
      : [params: P & { ns?: N; locale?: string; markers?: boolean }];

/**
 * A key with a Tag-typed param MAY render rich parts: `string | Rich`, because a handler
 * may return a string (the parts then join into one) and a missing key renders its key
 * text. Every other key renders a string.
 */
export type OutOf<P, Rich> = [P] extends [never]
  ? string
  : Tag extends P[keyof P]
    ? string | Rich
    : string;

/**
 * The params a `t()` rendering `Rich` takes. A `t()` that renders `RichParts` joins nothing
 * (the instance's own `i18n.t()`, `i18n.ns(name)`), so its tag handlers receive the parts of
 * the tag's children: with a binding registered ({@link TagChildren}) the `Tag` params get a
 * `RichParts` argument there, while the binding's own `t()` keeps the binding's children.
 * With no binding `Tag` takes `RichParts` already: the params pass unchanged, at no cost.
 */
type ParamsOut<P, Rich> = [keyof TagChildren] extends [never]
  ? P
  : [Rich] extends [RichParts]
    ? [RichParts] extends [Rich]
      ? [P] extends [never]
        ? P
        : [P] extends [NotAKey]
          ? P
          : { [K in keyof P]: HandlerOut<P[K]> }
      : P
    : P;

/**
 * One member of a param's type, per union member: exactly `Tag` (assignable both ways) becomes
 * a handler of `RichParts`; anything else keeps its type, so a `(s: string) => unknown` param,
 * which a binding's `Tag` is also assignable to, keeps its string argument.
 */
type HandlerOut<V> = V extends Tag ? (Tag extends V ? (chunks: RichParts) => unknown : V) : V;

/**
 * `t()` for namespace NS. Per call, `{ ns }` switches the namespace (and the key set),
 * `{ locale }` the locale and `{ markers: false }` opts out of editor marking; all are
 * optional members of the params object. `Rich` is what a rich key renders besides a string:
 * by default the instance's own (`i18n.t`, `RichParts`, its tag handlers given the parts,
 * whatever binding the program registered); a binding's `t` passes its node type (C2).
 */
export type TranslateFn<NS extends NsOf, Rich = RichParts> = <
  K extends KeysOf[N] | NotAKey,
  N extends NsOf = NS,
>(
  key: K,
  ...args: Args<N, ParamsOut<ParamsFor<N, K>, Rich>>
) => OutOf<ParamsFor<N, K>, Rich>;

/** K as {@link ParamsFor} takes it: a key of N, else (no namespace named) the typo marker. */
type KeyIn<N extends NsOf, K> = [K] extends [KeysOf[N] | NotAKey] ? K : NotAKey;

/**
 * `t()` of a project whose catalogs declare no `default` namespace (N1): no namespace is what a
 * bare key means, so a call names one, `t("title", { ns: "shop" })`, and is checked against that
 * namespace's keys. With no `ns`, `N` infers nothing (`never`) and the key errs: its
 * parameter type then names what to do (`… not assignable to parameter of type 'NotAKey |
 * { "no default namespace: pass { ns } to t(), or ns to <T>": never; }'`).
 */
export type NsTranslateFn<Rich = RichParts> = <
  K extends
    | KeysOf[N]
    | NotAKey
    | ([N] extends [never]
        ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
        : never),
  N extends NsOf = never,
>(
  key: K,
  ...args: Args<N, ParamsOut<ParamsFor<N, KeyIn<N, K>>, Rich>>
) => OutOf<ParamsFor<N, KeyIn<N, K>>, Rich>;

/**
 * A message's params as component props: none → `{}`, a key typo (`NotAKey`) → loose, so
 * only `i18nKey` errs. `never` is tested first: it extends `NotAKey` too. With `S` (a
 * binding whose `<T>` also takes a tag handler from a slot of the tag's name: Vue), the
 * `Tag` params are optional props — the slot may give the handler instead.
 */
type PropsOf<P, S> = [P] extends [never]
  ? {}
  : [P] extends [NotAKey]
    ? Record<string, unknown>
    : [S] extends [0]
      ? P
      : { [K in keyof P as Tag extends P[K] ? never : K]: P[K] } & {
          [K in keyof P as Tag extends P[K] ? K : never]?: P[K];
        };

/**
 * The `components` prop and the params of a `<T>`: `S = 1` makes the `Tag` params optional
 * always (Vue: a slot of the tag's name may render it) and takes any other attribute — so
 * vue-tsc, which hides an unknown attribute's error, still reports a required param that a
 * misspelt attribute left out (`nmae="x"` for `{name}`, DX review item 14); `S = 2` makes
 * them optional only when `components` is passed (React: without it nothing but a handler
 * prop renders a tag, so a missing handler stays a type error); `S = 0` never.
 */
type ComponentProps<P, S, C> = [S] extends [2]
  ? ({ components: C } & PropsOf<P, 1>) | ({ components?: undefined } & PropsOf<P, 0>)
  : [S] extends [1]
    ? { components?: C } & PropsOf<P, S> & Record<string, unknown>
    : { components?: C } & PropsOf<P, S>;

/**
 * A binding's typed `<T i18nKey ns? locale? markers? components? {...params}>`, rendering
 * `Out`; `C` is the type of its `components` prop (`never`: none), `S` the optionality of
 * the tag params ({@link ComponentProps}). The key
 * carries the same typo guard as `t()`: without `NotAKey` in K's constraint, a JSX
 * element infers K as the whole key union while it types the attributes, and the props
 * intersect every key's params — minutes of tsc on a 5k catalog, for a typo AND for a valid
 * key. Gated by `check:types-bench` and `check:types-ide` (JSX).
 */
export type TComponentFor<Out, S = 0, C = never> = <
  K extends KeysOf[N] | NotAKey,
  N extends NsOf = "default" & NsOf,
>(
  props: { i18nKey: K; ns?: N; locale?: string; markers?: boolean } & ComponentProps<
    ParamsFor<N, K>,
    S,
    C
  >,
) => Out;

/**
 * `<T>` bound to namespace NS (`useI18n(ns).T`): no `ns` prop, the same typo guard. `S` and
 * `C` as in {@link TComponentFor}.
 */
export type BoundTFor<NS extends NsOf, Out, S = 0, C = never> = <K extends KeysOf[NS] | NotAKey>(
  props: { i18nKey: K; ns?: never; locale?: string; markers?: boolean } & ComponentProps<
    ParamsFor<NS, K>,
    S,
    C
  >,
) => Out;

/**
 * The `<T>` of `useI18n()` in a project whose catalogs declare no `default` namespace (N1):
 * `<T i18nKey="title" ns="shop" />`, checked against that namespace's keys; with no `ns` the
 * key errs, saying so (as {@link NsTranslateFn}). `S` and `C` as in {@link TComponentFor}.
 */
export type NsTComponentFor<Out, S = 0, C = never> = <
  K extends
    | KeysOf[N]
    | NotAKey
    | ([N] extends [never]
        ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
        : never),
  N extends NsOf = never,
>(
  props: { i18nKey: K; ns?: N; locale?: string; markers?: boolean } & ComponentProps<
    ParamsFor<N, KeyIn<N, K>>,
    S,
    C
  >,
) => Out;

/** A param value a plain `{x}` prints as text (`String(value)`), or a list of them. */
type Printed = string | number | bigint | boolean | Date | null | undefined;

/** An object param that is no function (`call` is never): a call may return it as is. */
type NoHandler = { readonly [k: string]: unknown; call?: never } | (object & { call?: never });

/**
 * The params of `t()` in a project with no generated catalogs: a value `{x}` prints as text
 * (or a list of them), a tag handler that takes its children's parts, or an object that is no
 * function. `unknown` is none of them: it may be a handler of another argument type.
 */
export type CoreUntypedParams = Record<
  string,
  Printed | readonly Printed[] | ((children: RichParts) => unknown) | NoHandler
>;

/**
 * `t()` of a project with no generated catalogs: any key, any params. With params that
 * are all printed as text it returns a string; a function param may be a tag handler,
 * whose output comes back inside rich parts — so that call is typed `string | Rich`.
 * A plain `{x}` is always text, whatever its value: a framework node there prints
 * `String(value)`; markup comes from a tag.
 * `P` is the params type of that call: a binding passes its own, so an inline tag handler
 * gets its argument type. The core's own passes a handler its children's parts, as
 * {@link Tag} does with no binding registered: an inline handler gets `RichParts`, one
 * typed for a string is refused.
 */
export interface UntypedT<Rich = RichParts, P = Readonly<CoreUntypedParams>> {
  (key: string, params?: Readonly<Record<string, Printed | readonly Printed[]>>): string;
  (key: string, params?: P): string | Rich;
}

/**
 * The `t()` a binding hands out for namespace NS: typed when catalogs are declared. `default`
 * in a project that declares no `default` namespace: a call names its namespace (N1).
 */
export type TFor<NS extends string = "default", Rich = RichParts> = [NsOf] extends [never]
  ? UntypedT<Rich>
  : NS extends NsOf
    ? TranslateFn<NS, Rich>
    : NS extends "default"
      ? NsTranslateFn<Rich>
      : never;
