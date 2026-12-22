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
 * A namespace argument that types nothing else (`i18n.load(ns)`, `add(…, ns)`,
 * `has(key, { ns })`, the `namespaces` option): a literal, or a union of literals, is checked as
 * by {@link NsArg}, so a typo errs on it, while a name of no finite set — a `string` (from a URL
 * or a route param), an open template (`` `tenant-${string}` ``) or a branded string — passes as
 * it is.
 */
export type NsName<NS extends string> = {} extends Record<NS, unknown> ? string : NsArg<NS>;

/**
 * Whether a call with no namespace reads one that may exist: always without generated
 * catalogs, else only when they declare `default`.
 */
type DefaultReadable = [NsOf] extends [never] ? true : "default" extends NsOf ? true : false;

/**
 * The `this` of a call with no namespace (`useI18n()`, `getI18n()`, `useTranslation(event)`):
 * anything — unless the generated catalogs declare no `default`, when it is an object whose
 * one member is `Message`, so the bare call errs naming it (TS2684). Against the published
 * declarations TypeScript 6.0 and the 5.6 floor both print the alias with its argument, quotes
 * inside it escaped: `The 'this' context of type 'void' is not assignable to method's 'this' of
 * type 'BareCall<"no default namespace: call useI18n(\"<namespace>\")">'` (pinned by
 * `check:strict-consumer`, cases I and M); a copy of this type under another name prints that
 * name, or the object if inlined. A bare call would hold, load and wait for a namespace that does
 * not exist.
 */
export type BareCall<Message extends string> = DefaultReadable extends true
  ? unknown
  : { [K in Message]: never };

/**
 * `undefined` while a `default` may exist, else nothing. A hook's namespace argument is a declared
 * name (any string without generated catalogs) or this, and a binding writes that constraint as
 * `NsArg<string> | HookUndefined` in place, with no alias of its own: an unnamed union prints its
 * members in a diagnostic (`… parameter of type '"default" | "shop" | undefined'`), an alias its
 * name, which tells the reader nothing.
 */
export type HookUndefined = DefaultReadable extends true ? undefined : never;

declare const notDeclared: unique symbol;
/**
 * A member of the namespace type parameter's constraint in `getI18n()` and `useTranslation()`,
 * which no value has: when `ns` is no declared name, tsc infers that parameter as its whole
 * constraint, and this member tells that inference apart from a type argument naming a union.
 */
export type NotDeclared = { readonly [notDeclared]: true };

/**
 * The namespace a hook's argument reads: its name, and `default` when it may be `undefined`
 * (`useI18n(props.ns)` with `ns?: "shop"` reads `default` or `shop`, and its `t` takes the keys
 * of both).
 */
export type HookNs<A> = undefined extends string
  ? // `strictNullChecks` off: every type holds `undefined`, so only `undefined` itself reads it.
    [A] extends [undefined]
    ? "default"
    : Exclude<A, undefined>
  : Exclude<A, undefined> | (undefined extends A ? "default" : never);

declare const notAKey: unique symbol;
/**
 * Marker for "the key could not be inferred" (a typo): params stay loose, only the key errs.
 * Its name shows in the key diagnostic (`… not assignable to parameter of type 'NotAKey |
 * "a" | "b"'`), so it is named for the reader of that line.
 */
export type NotAKey = { [notAKey]: true };

export type U2I<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void
  ? I
  : never;

/**
 * Keys per namespace as a MAPPED type. tsc does not cache `keyof X` for a concrete X,
 * so `keyof Catalogs[N]` in a generic signature rebuilds the key union several times per
 * call — check time linear in catalog size (seconds at 20k keys). A property of a resolved
 * mapped type is cached once per program. Do NOT turn this into a conditional alias or a
 * typegen-emitted key union: both bring the O(keys) scan back.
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
 * marking the call's output. `ns`, `locale` and `markers` are options of the call, never
 * params of the message; `default` is reserved. A message param or tag may not
 * have one of those names, nor one `<T>` keeps for itself: `i18nKey` (`i18n-key`), `components`,
 * `key`, `ref` and Vue's `ref_for`, `ref_key` and `onVnode…` hooks. The type generator and
 * `comvi check` refuse them.
 */
export type Args<N, P> = [P] extends [never] // no params; tested FIRST: never extends NotAKey too
  ? [params?: { ns?: OneNs<N>; locale?: string; markers?: boolean }]
  : [P] extends [NotAKey]
    ? [params?: { ns?: NsOf; locale?: string; markers?: boolean } & Record<string, unknown>]
    : {} extends P // every param is optional (a hand-written augmentation)
      ? [params?: P & { ns?: OneNs<N>; locale?: string; markers?: boolean }]
      : [params: P & { ns?: OneNs<N>; locale?: string; markers?: boolean }];

/**
 * {@link Args} with `ns` required (a project whose catalogs declare no `default`): a call that
 * names its namespace by a type argument or an optional property still passes one at run time.
 */
type ArgsWithNs<N, P> = [P] extends [never]
  ? [params: { ns: OneNs<N>; locale?: string; markers?: boolean }]
  : [P] extends [NotAKey]
    ? [params: { ns: NsOf; locale?: string; markers?: boolean } & Record<string, unknown>]
    : [params: P & { ns: OneNs<N>; locale?: string; markers?: boolean }];

/**
 * The type of `ns` in a call: N, one namespace. A union (`ns: "shop" | "admin"` from a variable)
 * errs on `ns`: the key and the params are checked against one catalog, and which one the call
 * reads is not known. (Checking a key against every member instead costs every call that passes
 * `ns` a per-key instantiation — measured +21 % per call in `check:types-bench` — so the union is refused; that can be loosened later without breaking code.) A property
 * type, resolved only for a call that passes `ns`, once per namespace.
 */
type OneNs<N> = [N] extends [U2I<N>] ? N : N & { "ns must be one namespace, not a union": never };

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
 * whatever binding the program registered); a binding's `t` passes its node type.
 */
export type TranslateFn<NS extends NsOf, Rich = RichParts> = <
  K extends KeysOf[N] | NotAKey,
  N extends NsOf = NS,
>(
  key: K,
  ...args: Args<N, ParamsOut<ParamsFor<N, K>, Rich>>
) => OutOf<ParamsFor<N, K>, Rich>;

/**
 * `t()` of a project whose catalogs declare no `default` namespace: no namespace is what a bare
 * key means, so a call names one, `t("title", { ns: "shop" })`, checked against that namespace's
 * keys, `ns` required. With no `ns`, `N` infers nothing (`never`) and the key errs:
 * `… not assignable to parameter of type 'NotAKey | { "no default namespace: pass { ns } to t(),
 * or ns to <T>": never; }'`.
 */
type NoDefaultT<Rich> = <K extends KeysOf[N] | NotAKey, N extends NsOf = never>(
  // The message is the key's parameter type, not part of K's constraint: a conditional there
  // makes tsc build every namespace's key union when it checks this declaration (+13 MB at 20k
  // keys in check:types-bench).
  key: [N] extends [never]
    ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
    : K,
  ...args: [N] extends [never]
    ? [params?: Record<string, unknown>]
    : ArgsWithNs<N, ParamsOut<ParamsFor<N, K>, Rich>>
) => OutOf<ParamsFor<N, K>, Rich>;

/**
 * The keys every namespace of union NS has (each key set boxed, so the inferred intersection is
 * of the sets, not of their keys; tsc intersects two unions of literals in linear time).
 */
type KeysIn<NS> = (NS extends NsOf ? (x: { k: KeysOf[NS] }) => void : never) extends (
  x: infer I,
) => void
  ? I extends { k: unknown }
    ? I["k"]
    : never
  : never;

/**
 * `t()` for a union of namespaces (`useI18n(props.ns)` with `ns?: "shop"`, which reads `default`
 * or `shop`): a key every one of them has, its params the intersection over them.
 */
type CommonT<NS extends NsOf, Rich> = <K extends KeysOf[N] | NotAKey, N extends NsOf = NS>(
  key: [K] extends [KeysIn<N> | NotAKey] ? K : { "a key every namespace it reads has": never },
  ...args: Args<N, ParamsOut<ParamsFor<N, K>, Rich>>
) => OutOf<ParamsFor<N, K>, Rich>;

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
 * misspelt attribute left out (`nmae="x"` for `{name}`); `S = 2` makes
 * them optional only when `components` is passed (React: without it nothing but a handler
 * prop renders a tag, so a missing handler stays a type error); `S = 0` never.
 */
type ComponentProps<P, S, C> = [S] extends [2]
  ? ({ components: TagMap<P, C> } & PropsOf<P, 1>) | ({ components?: undefined } & PropsOf<P, 0>)
  : [S] extends [1]
    ? { components?: TagMap<P, C> } & PropsOf<P, S> & Record<string, unknown>
    : { components?: TagMap<P, C> } & PropsOf<P, S>;

declare const noTags: unique symbol;

/**
 * The `components` map of a message: an entry per tag it has, none required. A name the message
 * lacks errs where the map is written in place (a typo would render the tag as plain text); a
 * map kept in a variable may serve many messages, so its other names pass: `object` is what
 * stops tsc from asking such a map for at least one name of this message. A key typo stays
 * loose: only the key errs.
 */
type TagMap<P, C> = [C] extends [never]
  ? C
  : [P] extends [never]
    ? { readonly [noTags]?: never } & object
    : [P] extends [NotAKey]
      ? C
      : Tag extends P[keyof P]
        ? { readonly [K in keyof P as Tag extends P[K] ? K : never]?: C[keyof C] } & object
        : { readonly [noTags]?: never } & object;

/**
 * What a `<T>` returns: `Out`, and for a binding whose tags render through slots (`SP`: what a
 * slot receives; Vue) the slots the message has, in the member vue-tsc reads them from. It is
 * a type only. `props` is there because vue-tsc then looks a listener (`@vue:mounted`) up in it
 * too, and errs on every listener when it is missing. A key typo leaves the slots open.
 */
type OutWithSlots<P, Out, SP> = [SP] extends [never]
  ? Out
  : Out & {
      __ctx?: {
        props?: any;
        slots: [P] extends [never]
          ? {}
          : [P] extends [NotAKey]
            ? Record<string, (props: SP) => unknown>
            : { [K in keyof P as Tag extends P[K] ? K : never]?: (props: SP) => unknown };
      };
    };

/**
 * A binding's typed `<T i18nKey ns? locale? markers? components? {...params}>`, rendering
 * `Out`; `C` is the type of its `components` prop (`never`: none), `S` the optionality of
 * the tag params ({@link ComponentProps}). The key
 * carries the same typo guard as `t()`: without `NotAKey` in K's constraint, a JSX
 * element infers K as the whole key union while it types the attributes, and the props
 * intersect every key's params — minutes of tsc on a 5k catalog, for a typo AND for a valid
 * key. Gated by `check:types-bench` and `check:types-ide` (JSX).
 */
export type TComponentFor<Out, S = 0, C = never, SP = never> = DefaultReadable extends true
  ? <K extends KeysOf[N] | NotAKey, N extends NsOf = "default" & NsOf>(
      props: {
        // A union-valued `ns` errs here, on the key (cheaper in a template than on `ns`).
        i18nKey: [N] extends [U2I<N>] ? K : { "ns must be one namespace, not a union": never };
        ns?: N;
        locale?: string;
        markers?: boolean;
      } & ComponentProps<ParamsFor<N, K>, S, C>,
    ) => OutWithSlots<ParamsFor<N, K>, Out, SP>
  : // No `default` declared: `ns` is required, and a bare `<T i18nKey>` errs naming what to do.
    <K extends KeysOf[N] | NotAKey, N extends NsOf = never>(
      props: {
        i18nKey: [N] extends [never]
          ? { "no default namespace: pass { ns } to t(), or ns to <T>": never }
          : K;
        ns: OneNs<N>;
        locale?: string;
        markers?: boolean;
      } & ComponentProps<ParamsFor<N, K>, S, C>,
    ) => OutWithSlots<ParamsFor<N, K>, Out, SP>;

/**
 * `<T>` bound to namespace NS (`useI18n(ns).T`): no `ns` prop, the same typo guard. For a union
 * NS (a hook's argument that may be `undefined`), a key every member has. An NS that is no
 * declared namespace (after the hook's own error) is `never`. `S` and `C` as in
 * {@link TComponentFor}.
 */
export type BoundTFor<NS extends string, Out, S = 0, C = never, SP = never> = [NS] extends [NsOf]
  ? [NS] extends [U2I<NS>]
    ? <K extends KeysOf[NS & NsOf] | NotAKey>(
        props: { i18nKey: K; ns?: never; locale?: string; markers?: boolean } & ComponentProps<
          ParamsFor<NS & NsOf, K>,
          S,
          C
        >,
      ) => OutWithSlots<ParamsFor<NS & NsOf, K>, Out, SP>
    : <K extends KeysOf[NS & NsOf] | NotAKey>(
        props: {
          i18nKey: [K] extends [KeysIn<NS> | NotAKey]
            ? K
            : { "a key every namespace it reads has": never };
          ns?: never;
          locale?: string;
          markers?: boolean;
        } & ComponentProps<ParamsFor<NS & NsOf, K>, S, C>,
      ) => OutWithSlots<ParamsFor<NS & NsOf, K>, Out, SP>
  : never;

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
 * The `t()` a binding hands out for namespace NS: typed when catalogs are declared. A union NS
 * takes a key every member has; `default` in a project that declares none takes a key only with
 * its `ns`; any other undeclared NS (after the argument's own error) is `never`.
 */
export type TFor<NS extends string = "default", Rich = RichParts> = [NsOf] extends [never]
  ? UntypedT<Rich>
  : [NS] extends [NsOf]
    ? [NS] extends [U2I<NS>]
      ? TranslateFn<NS & NsOf, Rich>
      : CommonT<NS & NsOf, Rich>
    : [NS] extends ["default"]
      ? NoDefaultT<Rich>
      : never;
