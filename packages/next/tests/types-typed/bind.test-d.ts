/**
 * `getI18n.bindServerHooks({ locale, ns? })`, with generated catalogs: `locale` is required (a
 * string), `ns` is checked as in `getI18n()`, and `t` is inferred the same way. `getI18n()` takes
 * no binding option, its options type is still an object type an interface extends, and the helper
 * is still assignable where a plain function of its signature is expected. `pnpm test:types`
 * (tsconfig.test-types-typed.json; the catalogs are in namespaces.test-d.ts).
 */
import type { GetI18n, GetI18nOptions, ServerI18n } from "@comvi/next";

declare const getI18n: GetI18n;

export async function server(): Promise<string[]> {
  const a = (await getI18n.bindServerHooks({ locale: "en" })).t("title");
  const b = (await getI18n.bindServerHooks({ locale: "en", ns: "shop" })).t("cart.title", {
    count: 1,
  });
  const c = (await getI18n.bindServerHooks({ locale: "en", ns: ["shop", "admin"] })).t(
    "cart.title",
    { count: 1 },
  );
  // @ts-expect-error the same t as getI18n({ ns: "shop" }): a key of another namespace
  (await getI18n.bindServerHooks({ locale: "en", ns: "shop" })).t("title");
  // @ts-expect-error no argument
  await getI18n.bindServerHooks();
  // @ts-expect-error no locale
  await getI18n.bindServerHooks({ ns: "shop" });
  // @ts-expect-error locale undefined
  await getI18n.bindServerHooks({ locale: undefined });
  // @ts-expect-error locale null
  await getI18n.bindServerHooks({ locale: null });
  // @ts-expect-error a misspelt namespace
  await getI18n.bindServerHooks({ locale: "en", ns: "acount" });
  // @ts-expect-error getI18n() has no binding option
  await getI18n({ locale: "en", bind: true });
  return [a, b, c];
}

// The options type stays one object type: an interface extends it.
export interface PageOptions extends GetI18nOptions {
  extra?: string;
}
export const page: PageOptions = { locale: "en", extra: "x" };

// The helper is still a plain function of its signature.
export const plain: (options?: GetI18nOptions) => Promise<ServerI18n> = getI18n;
