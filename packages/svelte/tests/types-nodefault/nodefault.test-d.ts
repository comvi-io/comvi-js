/**
 * A project whose generated catalogs declare no `default` namespace (N1): `useI18n()`'s `t`
 * takes a key only with its namespace, and checks it against that namespace's keys (no rich
 * key, as in any project); its `<T>` is the exported `<T>`, which takes `ns`.
 * `useI18n("shop")` is typed as in any project. `pnpm test:types`
 * (tsconfig.test-types-nodefault.json): every `@ts-expect-error` must fire, every other line
 * compile.
 */
import { useI18n, type BoundT, type Tag, type TComponent } from "../../src";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number }; terms: { link: Tag } };
    admin: { dash: never };
  }
}

export function setup() {
  const { t } = useI18n();
  const a: string = t("title", { ns: "shop" });
  const b: string = t("cart.title", { ns: "shop", count: 1 });
  // @ts-expect-error no namespace: there is no default one
  t("title");
  // @ts-expect-error no namespace, with params
  t("cart.title", { count: 1 });
  // @ts-expect-error a key of another namespace
  t("dash", { ns: "shop" });
  // @ts-expect-error a missing param
  t("cart.title", { ns: "shop" });
  // @ts-expect-error a rich key is <T>'s
  t("terms", { ns: "shop", link: (c: string) => c });
  const c: string = useI18n("shop").t("cart.title", { count: 1 });
  return [a, b, c];
}

type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
export const sameT: Equal<BoundT, TComponent> = true;
