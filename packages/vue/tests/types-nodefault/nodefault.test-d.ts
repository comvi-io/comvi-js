/**
 * A project whose generated catalogs declare no `default` namespace. `pnpm test:types`
 * (tsconfig.test-types-nodefault.json, vue-tsc): every `@ts-expect-error` must fire, every other
 * line compile. Templates: NoDefault.vue.
 *
 * A bare `useI18n()` is a type error: it would hold, load and wait for a `default` that does not
 * exist. `useI18n("shop")` is the way; its `t` reads another namespace with `{ ns }`. The raw
 * `i18n.t`, `$t` and the exported `<T>` take a key only with its namespace, `ns` required.
 */
import type { VNodeChild } from "vue";
import { createI18n, T, useI18n, type Tag } from "../../src";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number }; terms: { link: Tag } };
    admin: { dash: never };
  }
}

const Tc = T as unknown as (props: object) => VNodeChild;
void Tc;

 
declare const loose: any;

export function setup() {
  // A bare hook: no default namespace; the message names what to call.
  useI18n(); // error: TS2684 BareCall<"no default namespace: call useI18n(
  // `undefined` reads `default`, which does not exist.
  useI18n(undefined); // error: TS2345 Argument of type 'undefined' is not assignable to parameter of type '"shop" | "admin"'
  // A misspelt namespace names the declared ones.
  useI18n("acount"); // error: TS2345 Argument of type '"acount"' is not assignable to parameter of type '"shop" | "admin"'
  // `any` passes (K2 follow-up 2).
  useI18n(loose).t("title", { ns: "shop" });
  const { t, T: ShopT } = useI18n("shop");
  const a: string = t("title");
  const b: string = t("cart.title", { count: 1 });
  const c: string = t("dash", { ns: "admin" });
  // @ts-expect-error a key of another namespace
  t("dash");
  const e1: VNodeChild = ShopT({ i18nKey: "title" });
  // @ts-expect-error a bound <T> takes no `ns`
  const e2: VNodeChild = ShopT({ i18nKey: "title", ns: "admin" });
  return [a, b, c, e1, e2];
}

// The raw instance: `ns` required.
const i18n = createI18n({ locale: "en", namespaces: ["shop", "admin"] });
export const raw: string = i18n.t("title", { ns: "shop" });
// No namespace: the message says what to pass.
i18n.t("title"); // error: TS2345 no default namespace: pass { ns } to t(), or ns to <T>
// @ts-expect-error a type argument names the namespace, but nothing passes it at run time
i18n.t<"title", "shop">("title");
declare const bag: { ns?: "shop" };
// @ts-expect-error an option bag whose `ns` may be missing
i18n.t("title", bag);
// @ts-expect-error a typed t is no `(key: string) => string`
export const f: (key: string) => string = i18n.t;
