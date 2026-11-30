/**
 * A project whose generated catalogs declare no `default` namespace (N1): `useI18n()`'s `t` and
 * `<T>` take a key only with its namespace, and check it against that namespace's keys;
 * `useI18n("shop")` is typed as in any project. `pnpm test:types`
 * (tsconfig.test-types-nodefault.json): every `@ts-expect-error` must fire, every other line
 * compile.
 */
import type { JSX } from "solid-js";
import type { BoundTFor, NsTComponentFor } from "@comvi/core";
import { useI18n, type Tag, type TagComponent, type UseI18n } from "../../src";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number }; terms: { link: Tag } };
    admin: { dash: never };
  }
}

export function Component() {
  const { t, T } = useI18n();
  const a: string = t("title", { ns: "shop" });
  const b: string = t("cart.title", { ns: "shop", count: 1 });
  const r: string | JSX.Element = t("terms", { ns: "shop", link: (c) => <a>{c}</a> });
  // @ts-expect-error no namespace: there is no default one
  t("title");
  // @ts-expect-error no namespace, with params
  t("cart.title", { count: 1 });
  // @ts-expect-error a key of another namespace
  t("dash", { ns: "shop" });
  // @ts-expect-error a missing param
  t("cart.title", { ns: "shop" });
  const e1: JSX.Element = <T i18nKey="title" ns="shop" />;
  const e2: JSX.Element = <T i18nKey="cart.title" ns="shop" count={1} />;
  const e3: JSX.Element = <T i18nKey="terms" ns="shop" components={{ link: "a" }} />;
  // @ts-expect-error no namespace on the <T> of useI18n()
  const e4: JSX.Element = <T i18nKey="title" />;
  // @ts-expect-error a key of another namespace
  const e5: JSX.Element = <T i18nKey="dash" ns="shop" />;
  // @ts-expect-error a missing param
  const e6: JSX.Element = <T i18nKey="cart.title" ns="shop" />;
  // useI18n(ns) is typed as in any project: its keys, no `ns` prop.
  const shop = useI18n("shop");
  const c: string = shop.t("cart.title", { count: 1 });
  const ShopT = shop.T;
  const e7: JSX.Element = <ShopT i18nKey="title" />;
  // @ts-expect-error a bound <T> takes no `ns`
  const e8: JSX.Element = <ShopT i18nKey="title" ns="shop" />;
  return [a, b, r, c, e1, e2, e3, e4, e5, e6, e7, e8];
}

type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
type C = Readonly<Record<string, TagComponent>>;
export const sameT: Equal<UseI18n["T"], NsTComponentFor<JSX.Element, 2, C>> = true;
export const sameBound: Equal<UseI18n<"shop">["T"], BoundTFor<"shop", JSX.Element, 2, C>> = true;
