/**
 * Types of the binding with generated catalogs (typegen, lot 3, emits this augmentation).
 * Compiled by `pnpm test:types` (tsconfig.test-types.json): every `@ts-expect-error` must
 * fire, and every other line must compile.
 */
import type { Accessor, JSX, createComponent } from "solid-js";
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
  type I18nProviderProps,
} from "./lib";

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
export const app = (
  <I18nProvider i18n={i18n} loading={<i />}>
    <T i18nKey="greeting" name="Ann" />
    <T i18nKey="cart.title" ns="shop" count={1} />
    <T i18nKey="terms" link={(c: JSX.Element) => <a>{c}</a>} />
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
    {/* A tag param is optional when `components` is passed: it may render the tag. */}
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
  const { t, locale, dir, isFetching, isReady, setLocale } = useI18n();
  const s: string = t("greeting", { name: "Ann" });
  const r: JSX.Element = t("terms", { link: (c) => <a>{c}</a> });
  // The registered TagChildren types an inline handler's argument: one JSX element.
  t("terms", {
    link: (c) => {
      const node: JSX.Element = c;
      return <a>{node}</a>;
    },
  });
  // @ts-expect-error a handler's argument is a JSX.Element, not a number (was `any`)
  t("terms", { link: (c: number) => c });
  const n: string = t("cart.title", { ns: "shop", count: 2 });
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
  // @ts-expect-error missing param
  t("greeting");
  // @ts-expect-error typo key
  t("greting", { name: "x" });
  // @ts-expect-error a default-namespace key on the shop t
  shop.t("title");
  // The bound <T> of useI18n("shop") is typed by the shop keys (R3-5(b)).
  const ShopT = shop.T;
  const bt = <ShopT i18nKey="cart.title" count={1} markers={false} />;
  // @ts-expect-error a default-namespace key on the bound shop <T>
  const bt2 = <ShopT i18nKey="greeting" name="x" />;
  // @ts-expect-error missing param on the bound <T>
  const bt3 = <ShopT i18nKey="cart.title" />;
  const DefT = useI18n().T;
  const bt5 = <DefT i18nKey="terms" components={{ link: "a" }} />;
  const bt6 = <DefT i18nKey="terms" link={(x) => <a>{x}</a>} />;
  // @ts-expect-error a missing tag handler on the bound <T>, no components
  const bt7 = <DefT i18nKey="terms" />;
  const l: Accessor<string> = locale;
  const d: Accessor<"ltr" | "rtl"> = dir;
  const b: Accessor<boolean> = isFetching;
  const y: Accessor<boolean> = isReady;
  // setLocale resolves with the failure or nothing: exactly Promise<Error | undefined>.
  const p: [Same<ReturnType<typeof setLocale>, Promise<Error | undefined>>, unknown] = [
    true,
    setLocale("de"),
  ];
  return [s, r, n, c, bt, bt2, bt3, bt5, bt6, bt7, l, d, b, y, p];
}

/**
 * The binding's `<T>` types ARE the core's guarded ones with the `components` prop: the types
 * bench measures exactly these, so a binding type that drifts fails here.
 */
type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
type C = Readonly<Record<string, TagComponent>>;
export const sameT: Equal<typeof T, TComponentFor<JSX.Element, 2, C>> = true;
export const sameBound: Equal<UseI18n<"shop">["T"], BoundTFor<"shop", JSX.Element, 2, C>> = true;

/** `true` only when A and B are the same type (not merely assignable either way). */
type Same<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

/**
 * Owner decision 02.12 (hedge A): the public types name Solid's element through
 * `ReturnType<typeof createComponent>`, which on Solid 1 is `JSX.Element` itself — identical,
 * not merely assignable — wherever an app meets it.
 */
export const sameChildren: Same<I18nProviderProps["children"], JSX.Element | undefined> = true;
export const sameLoading: Same<I18nProviderProps["loading"], JSX.Element | undefined> = true;
export const sameProvider: Same<ReturnType<typeof I18nProvider>, JSX.Element> = true;
export const sameAlias: Same<ReturnType<typeof createComponent>, JSX.Element> = true;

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
