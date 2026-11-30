/**
 * `getI18n()`'s namespace (C3, K2 review items 2 and 4): the type argument is the value's own —
 * it cannot be given without `ns`, nor disagree with it — and `GetI18nOptions<"shop">` requires
 * `ns`. `t` is bound to the FIRST name of a list. `pnpm test:types`
 * (tsconfig.test-types-typed.json; the catalogs are in namespaces.test-d.ts).
 */
import type { GetI18n, GetI18nOptions } from "@comvi/next";

declare const getI18n: GetI18n;

export async function server(): Promise<string[]> {
  const a = (await getI18n()).t("title");
  const b = (await getI18n({ ns: "shop" })).t("cart.title", { count: 1 });
  const c = (await getI18n<"shop">({ ns: "shop" })).t("cart.title", { count: 1 });
  const d = (await getI18n({ locale: "en" })).t("greeting", { name: "Ann" });
  // A list: `t` is bound to its first name; the others load beside it.
  const list = await getI18n({ ns: ["shop", "admin"] });
  const e = list.t("cart.title", { count: 1 });
  // @ts-expect-error a key of a tail name: `t` reads the first
  list.t("dash");
  const f = (await getI18n({ ns: ["admin", "shop"] })).t("dash");
  // A separately annotated object.
  const o: GetI18nOptions<"shop"> = { ns: "shop" };
  const g = (await getI18n<"shop">(o)).t("cart.title", { count: 1 });
  // @ts-expect-error a namespace type argument without `ns`
  await getI18n<"shop">();
  // @ts-expect-error nor with other options only
  await getI18n<"shop">({ locale: "en" });
  // @ts-expect-error a type argument that disagrees with the value
  await getI18n<"shop">({ ns: "admin" });
  // @ts-expect-error a type argument with an undeclared member
  await getI18n<"shop" | "typo">({ ns: "admin" });
  // @ts-expect-error a misspelt namespace
  await getI18n({ ns: "acount" });
  // @ts-expect-error a misspelt tail name
  await getI18n({ ns: ["shop", "acount"] });
  return [a, b, c, d, e, f, g];
}

// @ts-expect-error `GetI18nOptions<"shop">` names `shop`
export const noNs = { locale: "en" } satisfies GetI18nOptions<"shop">;
export const withNs = { ns: "shop" } satisfies GetI18nOptions<"shop">;
