/**
 * A project whose generated catalogs declare no `default` namespace: `getI18n()` with no `ns`
 * and the client's bare `useI18n()` are type errors (each would hold, load and wait for a
 * `default` that does not exist); a named namespace is the way. `pnpm test:types`
 * (tsconfig.test-types-nodefault.json).
 */
import { useI18n, type GetI18n } from "@comvi/next";

declare module "@comvi/next" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number } };
    admin: { dash: never };
  }
}

declare const getI18n: GetI18n;

export async function server(): Promise<string[]> {
  // @ts-expect-error no `ns`: no default namespace
  await getI18n();
  // @ts-expect-error no `ns` with other options
  await getI18n({ locale: "en" });
  const { t } = await getI18n({ ns: "shop" });
  return [t("title"), t("dash", { ns: "admin" })];
}

export function client(): string {
  // @ts-expect-error a bare hook: no default namespace
  useI18n();
  return useI18n("shop").t("cart.title", { count: 1 });
}
