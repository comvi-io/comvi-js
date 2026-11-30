/**
 * `useTranslation()` where the generated catalogs declare no `default`: with no `ns` it is a type
 * error (it would await a `default` that does not exist); a named namespace is the way.
 * `pnpm test:types` (tsconfig.test-types-nodefault.json).
 */
import { expectTypeOf, it } from "vitest";
import type { H3Event } from "h3";
import { useTranslation } from "../../src/runtime/server/utils/useTranslation";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never };
    admin: { dash: never };
  }
}

export async function route(event: H3Event): Promise<string[]> {
  // @ts-expect-error no `ns`: no default namespace
  await useTranslation(event);
  // @ts-expect-error no `ns` with the locale only
  await useTranslation(event, { locale: "en" });
  const { t } = await useTranslation(event, { ns: "shop" });
  return [t("title"), t("dash", { ns: "admin" })];
}

it("compiles as declared above", () => {
  expectTypeOf(route).toBeFunction();
});
