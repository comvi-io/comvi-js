/**
 * `getI18n<"shop">()` without `ns` (C3): the type argument would promise `shop` keys while `t`
 * reads `default`, so a namespace type argument comes with the `ns` option.
 * `pnpm test:types` (tsconfig.test-types-typed.json).
 */
import type { GetI18n } from "@comvi/next";

declare const getI18n: GetI18n;

export async function server(): Promise<string[]> {
  const a = (await getI18n()).t("title");
  const b = (await getI18n({ ns: "shop" })).t("cart.title", { count: 1 });
  const c = (await getI18n<"shop">({ ns: "shop" })).t("cart.title", { count: 1 });
  const d = (await getI18n({ locale: "en" })).t("greeting", { name: "Ann" });
  // @ts-expect-error a namespace type argument without `ns`
  await getI18n<"shop">();
  // @ts-expect-error nor with other options only
  await getI18n<"shop">({ locale: "en" });
  return [a, b, c, d];
}
