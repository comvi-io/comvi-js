/**
 * Types of the binding with generated catalogs (typegen, lot 3, emits this augmentation).
 * Compiled by `pnpm test:types` (tsconfig.test-types.json): every `@ts-expect-error` must
 * fire, and every other line must compile.
 */
import type { ReactElement, ReactNode } from "react";
import type { RichParts, TranslateFn } from "@comvi/core";
import type { BoundTFor, TComponentFor } from "@comvi/core/internal";
import {
  createI18n,
  I18nProvider,
  T,
  useI18n,
  type Tag,
  type NsArg,
  type TagComponent,
  type TComponent,
  type UseI18n,
} from "./lib";
// @ts-expect-error -- not a public name: no prop or option takes it (release review R)
import type { ProviderCatalogs as _ProviderCatalogs } from "../../src";

declare module "@comvi/core" {
  interface Catalogs {
    default: {
      greeting: { name: string };
      title: never;
      items: { count: number };
      terms: { link: Tag };
      shared: { m: string };
    };
    shop: { "cart.title": { count: number }; shared: { n: number } };
  }
}

const i18n = createI18n({ locale: "en" });
const shared = { link: "a", strong: "strong" };
const other = { strong: "strong" };
const open: Record<string, TagComponent> = {};
export const app: ReactElement = (
  <I18nProvider i18n={i18n} loading={<i />} suspense>
    <T i18nKey="greeting" name="Ann" />
    <T i18nKey="cart.title" ns="shop" count={1} />
    <T i18nKey="terms" link={(c: ReactNode) => <a>{c}</a>} />
    <T i18nKey="greeting" name="Ann" markers={false} />
    <T i18nKey="title" markers={false} />
    {/* @ts-expect-error markers is a boolean option */}
    <T i18nKey="title" markers="no" />
    {/* @ts-expect-error unknown key */}
    <T i18nKey="greting" name="Ann" />
    {/* @ts-expect-error missing param */}
    <T i18nKey="greeting" />
    {/* @ts-expect-error a key of another namespace */}
    <T i18nKey="cart.title" count={1} />
    {/* A tag param is optional when `components` is passed: it may render the tag (lot 4b). */}
    <T i18nKey="terms" components={{ link: "a" }} />
    {/* @ts-expect-error without `components` a tag still needs its handler */}
    <T i18nKey="terms" />
    <T i18nKey="terms" components={{ link: { component: "a", props: { href: "/terms" } } }} />
    {/* @ts-expect-error a typo in `components` (COMVI-334) */}
    <T i18nKey="terms" components={{ lnk: "a" }} />
    {/* @ts-expect-error a name the message lacks beside the right one */}
    <T i18nKey="terms" components={{ link: "a", lnk: "a" }} />
    {/* @ts-expect-error a message with no tags */}
    <T i18nKey="greeting" name="Ann" components={{ link: "a" }} />
    {/* A map kept in a variable may serve many messages: names this one lacks pass. */}
    <T i18nKey="terms" components={shared} />
    <T i18nKey="terms" components={other} />
    <T i18nKey="title" components={shared} />
    <T i18nKey="terms" components={open} />
    {/* @ts-expect-error a component entry is not a number */}
    <T i18nKey="terms" components={{ link: 1 }} />
    {/* @ts-expect-error a handler prop still has its type */}
    <T i18nKey="terms" link={(c: number) => c} />
  </I18nProvider>
);

export function Component() {
  const { t, locale, dir, isFetching, setLocale } = useI18n();
  const s: string = t("greeting", { name: "Ann" });
  // A rich key may still render a string: a handler can return one, and a missing key
  // renders its key text (lot 4d) — the type says so.
  const r: string | ReactElement = t("terms", { link: (c) => <a>{c}</a> });
  // @ts-expect-error a rich key is not always an element: this handler returns a string
  const r2: ReactElement = t("terms", { link: () => "terms" });
  void r2;
  // The registered TagChildren types an inline handler's argument: one React node.
  t("terms", {
    link: (c) => {
      const node: ReactNode = c;
      return <a>{node}</a>;
    },
  });
  // @ts-expect-error a handler's argument is a ReactNode, not a number (was `any`)
  t("terms", { link: (c: number) => c });
  const n: string = t("cart.title", { ns: "shop", count: 2 });
  const m: string = t("greeting", { name: "Ann", markers: false });
  void m;
  const shop = useI18n("shop");
  // Every member of the result is read-only (K2 review item 7).
  // @ts-expect-error locale is read-only: switch with setLocale()
  shop.locale = "de";
  // @ts-expect-error t is read-only
  shop.t = useI18n("shop").t;
  // The namespace type argument is the value's own (C3, K2 review item 2): it cannot promise
  // other keys than those of the namespace read.
  const explicit: string = useI18n<"shop">("shop").t("cart.title", { count: 1 });
  // @ts-expect-error a namespace type argument without the namespace argument
  useI18n<"shop">();
  // @ts-expect-error nor with an `undefined` argument
  useI18n<"shop">(undefined);
  // @ts-expect-error a type argument that disagrees with the value
  useI18n<"shop">("default");
  // @ts-expect-error a type argument with an undeclared member
  useI18n<"shop" | "typo">("shop");
  // @ts-expect-error `string` is no declared namespace
  useI18n<string>();
  void explicit;
  useI18n(undefined);
  // A namespace that may be `undefined` reads `default` or `shop`: its t takes a key of both.
  const maybe = useI18n(Math.random() ? ("shop" as const) : undefined);
  const common: string = maybe.t("shared", { m: "x", n: 1 });
  // @ts-expect-error a key only `shop` has
  maybe.t("cart.title", { count: 1 });
  // @ts-expect-error the params of one namespace only
  maybe.t("shared", { m: "x" });
  void common;
  // A wrapper hook forwards a namespace typed `NsArg<string>`.
  const useFeature = <N extends NsArg<string>>(ns: N) => useI18n(ns);
  const viaWrapper: string = useFeature("shop").t("cart.title", { count: 1 });
  void viaWrapper;
  const c: string = shop.t("cart.title", { count: 1 });
  // @ts-expect-error a rich key is an element, not a string
  const e1: string = t("terms", { link: (x) => x });
  // @ts-expect-error missing param
  t("greeting");
  // @ts-expect-error typo key
  t("greting", { name: "x" });
  // @ts-expect-error a default-namespace key on the shop t
  shop.t("title");
  // The bound <T> of useI18n("shop") is typed by the shop keys (R3-5(b)).
  const ShopT = shop.T;
  const bt: ReactNode = <ShopT i18nKey="cart.title" count={1} markers={false} />;
  // @ts-expect-error a default-namespace key on the bound shop <T>
  const bt2: ReactNode = <ShopT i18nKey="greeting" name="x" />;
  // @ts-expect-error missing param on the bound <T>
  const bt3: ReactNode = <ShopT i18nKey="cart.title" />;
  // @ts-expect-error a typo on the bound <T> (the key errs; its params stay loose, R3-2)
  const bt4: ReactNode = <ShopT i18nKey="cart.titel" count={1} />;
  // The bound default <T>: a tag needs its handler unless `components` is passed.
  const DefT = useI18n().T;
  const bt5: ReactNode = <DefT i18nKey="terms" components={{ link: "a" }} />;
  const bt6: ReactNode = <DefT i18nKey="terms" link={(x) => <a>{x}</a>} />;
  // @ts-expect-error a missing tag handler on the bound <T>, no components
  const bt7: ReactNode = <DefT i18nKey="terms" />;
  const l: string = locale;
  const d: "ltr" | "rtl" = dir;
  const b: boolean = isFetching;
  // setLocale resolves with the failure or nothing: exactly Promise<Error | undefined>.
  const p: [Same<ReturnType<typeof setLocale>, Promise<Error | undefined>>, unknown] = [
    true,
    setLocale("de"),
  ];
  return [s, r, n, c, e1, bt, bt2, bt3, bt4, bt5, bt6, bt7, l, d, b, p];
}

/**
 * `TranslateFn<NS>` with no second argument is the instance's `i18n.t` (C2), whatever binding
 * the program registered: a rich key renders `string | RichParts` and its handler gets the parts
 * (the binding's own `t` is `TranslateFn<NS, ReactElement>`, `TFor<NS, ReactElement>`).
 */
declare const coreT: TranslateFn<"default">;
export const coreRich: string | RichParts = coreT("terms", { link: (c) => c.join("") });
// @ts-expect-error a rich key may render parts, not only a string
export const coreText: string = coreT("terms", { link: (c) => c.join("") });
export const coreAsT: TranslateFn<"default"> = createI18n({ locale: "en" }).t;

/**
 * The binding's `<T>` types ARE the core's guarded ones with the `components` prop (lot 4b):
 * the types bench (scripts/types-bench/gen.mjs JSX_LIB) measures exactly these, so a binding
 * type that drifts from the measured one fails here.
 */
type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
type C = Readonly<Record<string, TagComponent>>;
export const sameT: Equal<typeof T, TComponentFor<ReactNode, 2, C>> = true;
export const sameBound: Equal<UseI18n<"shop">["T"], BoundTFor<"shop", ReactNode, 2, C>> = true;

/** `true` only when A and B are the same type (not merely assignable either way). */
type Same<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

// A wrapper generic over the key cannot pass a `components` map on: which tags the message has is
// not known there. One generic over nothing can, and so can a wrapper typed as `<T>` itself.
export const Rich = <K extends "terms" | "title">(p: { k: K; map: typeof open }) => (
  // @ts-expect-error the map of a generic key
  <T i18nKey={p.k} components={p.map} />
);
export const RichTerms = (p: { k: "terms" | "title"; map: typeof open }) => (
  <T i18nKey={p.k} components={p.map} />
);
export const RichT: TComponent = (p) => <T {...p} />;
