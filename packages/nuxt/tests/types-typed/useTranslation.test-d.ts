/**
 * `useTranslation()` in a Nitro route with generated catalogs (C3, K2 review items 2 and 4): the
 * namespace type argument is the value's own — it cannot be given without `ns`, nor disagree with
 * it — `UseTranslationOptions<"shop">` requires `ns`, and `t` takes the keys of the namespace it
 * reads. `pnpm test:types` (tsconfig.test-types-typed.json).
 */
import { expectTypeOf, it } from "vitest";
import type { H3Event } from "h3";
import {
  useTranslation,
  type UseTranslationOptions,
} from "../../src/runtime/server/utils/useTranslation";

declare module "@comvi/core" {
  interface Catalogs {
    default: { title: never };
    shop: { "cart.title": { count: number } };
    admin: { dash: never };
  }
}

export async function route(event: H3Event): Promise<string[]> {
  const a = (await useTranslation(event)).t("title");
  const b = (await useTranslation(event, { ns: "shop" })).t("cart.title", { count: 1 });
  const c = (await useTranslation<"shop">(event, { ns: "shop" })).t("cart.title", { count: 1 });
  const o: UseTranslationOptions<"shop"> = { ns: "shop" };
  const d = (await useTranslation(event, o)).t("cart.title", { count: 1 });
  // @ts-expect-error a key of another namespace
  (await useTranslation(event, { ns: "shop" })).t("title");
  // @ts-expect-error a namespace type argument without `ns`
  await useTranslation<"shop">(event);
  // @ts-expect-error nor with the locale only
  await useTranslation<"shop">(event, { locale: "en" });
  // @ts-expect-error a type argument that disagrees with the value
  await useTranslation<"shop">(event, { ns: "admin" });
  // @ts-expect-error a type argument with an undeclared member
  await useTranslation<"shop" | "typo">(event, { ns: "admin" });
  // @ts-expect-error a misspelt namespace
  await useTranslation(event, { ns: "acount" });
  return [a, b, c, d];
}

// @ts-expect-error `UseTranslationOptions<"shop">` names `shop`
export const noNs = { locale: "en" } satisfies UseTranslationOptions<"shop">;

it("compiles as declared above", () => {
  expectTypeOf(route).toBeFunction();
});
