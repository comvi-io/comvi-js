/**
 * `getI18n({ locale, bind: true })`, with generated catalogs: `bind` takes a boolean (or
 * `undefined`) and nothing else, beside `locale`, `ns` and an `ns` list; that a binding needs
 * `locale` is a run-time check. A misspelt option is refused, and the options type stays an
 * object type an interface extends. `pnpm test:types`
 * (tsconfig.test-types-typed.json; the catalogs are in namespaces.test-d.ts).
 */
import type { GetI18n, GetI18nOptions } from "@comvi/next";

declare const getI18n: GetI18n;
declare const flag: boolean;

export async function server(): Promise<string[]> {
  const a = (await getI18n({ locale: "en", bind: true })).t("title");
  // `bind: true` without `locale` type-checks (an annotated options value must stay passable);
  // it throws at run time.
  const b = (await getI18n({ bind: false })).t("title");
  const c = (await getI18n({ locale: "en", ns: "shop", bind: true })).t("cart.title", { count: 1 });
  const d = (await getI18n({ locale: "en", ns: ["default", "shop"], bind: flag })).t("title");
  await getI18n({ locale: "en", bind: undefined });
  await getI18n({ locale: "en", bind: false });
  // @ts-expect-error `bind` is a boolean
  await getI18n({ locale: "en", bind: "yes" });
  // @ts-expect-error `bind` is a boolean, with an ns too
  await getI18n({ locale: "en", ns: "shop", bind: 1 });
  // @ts-expect-error a misspelt option
  await getI18n({ locale: "en", bnd: true });
  return [a, b, c, d];
}

export const withBind = { locale: "en", bind: true } satisfies GetI18nOptions;
// @ts-expect-error `bind` is a boolean in the options type too
export const badBind = { locale: "en", bind: "true" } satisfies GetI18nOptions;
// The options type stays one object type: an interface extends it, as before `bind`.
export interface PageOptions extends GetI18nOptions {
  extra?: string;
}
export const page: PageOptions = { locale: "en", bind: true, extra: "x" };
