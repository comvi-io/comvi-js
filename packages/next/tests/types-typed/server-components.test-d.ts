/**
 * `useI18n()`, `useLocale()` and `<T>` in a Server Component, with generated catalogs: the
 * server build's forms have the root's types, so a component with no `"use client"` (async or
 * not) gets the same checks as a Client Component: a misspelt key or namespace is refused.
 * `pnpm test:types` (tsconfig.test-types-typed.json; the catalogs are in namespaces.test-d.ts).
 */
import { T, useI18n, useLocale } from "@comvi/next";
import type * as Server from "../../src/index.server";

type Equal<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? 1 : 0;
// The server build exports the same types as the root (one declaration file for both builds).
export const same: [
  Equal<typeof Server.useI18n, typeof useI18n>,
  Equal<typeof Server.useLocale, typeof useLocale>,
  Equal<typeof Server.T, typeof T>,
] = [1, 1, 1];

export function Title(): string[] {
  const { t } = useI18n();
  const shop = useI18n("shop");
  const ok = [t("greeting", { name: "Ann" }), shop.t("cart.title", { count: 1 }), useLocale()];
  // @ts-expect-error a misspelt key
  t("titel");
  // @ts-expect-error a key of another namespace
  t("cart.title", { count: 1 });
  // @ts-expect-error a misspelt namespace
  useI18n("shpo");
  T({ i18nKey: "title" });
  T({ i18nKey: "cart.title", ns: "shop", count: 2 });
  // @ts-expect-error <T> with a misspelt key
  T({ i18nKey: "titel" });
  // @ts-expect-error <T> with a misspelt namespace
  T({ i18nKey: "cart.title", ns: "shpo", count: 2 });
  return ok;
}

export async function AsyncTitle(): Promise<string> {
  await Promise.resolve();
  const { t } = useI18n("admin");
  // @ts-expect-error a key of another namespace, in an async component
  t("title");
  return t("dash");
}
