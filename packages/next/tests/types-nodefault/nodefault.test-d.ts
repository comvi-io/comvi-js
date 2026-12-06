/**
 * A project whose generated catalogs declare no `default` namespace: `getI18n()` with no `ns`
 * and the client's bare `useI18n()` are type errors (each would hold, load and wait for a
 * `default` that does not exist); a named namespace is the way. `pnpm test:types`
 * (tsconfig.test-types-nodefault.json): each line marked `// error: TSxxxx <text>` gets that
 * diagnostic (tooling/pin-diagnostics.mjs), every other line compiles.
 */
import { useI18n, type GetI18n, type GetI18nOptions } from "@comvi/next";

declare module "@comvi/next" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number } };
    admin: { dash: never };
  }
}

declare const getI18n: GetI18n;

declare const loose: any;

export async function server(): Promise<string[]> {
  // No `ns`: no default namespace; the message names what to pass.
  await getI18n(); // error: TS2684 BareCall<"no default namespace: call getI18n({ ns:
  // No `ns` with other options.
  await getI18n({ locale: "en" }); // error: TS2684 BareCall<"no default namespace: call getI18n({ ns:
  // A misspelt namespace: one diagnostic, naming the declared ones.
  await getI18n({ ns: "acount" }); // error: TS2322 Type '"acount"' is not assignable to type '"shop" | "admin"
  // `any` passes (K2 follow-up 2); `ns: undefined` would read a `default` that does not exist.
  await getI18n({ ns: loose });
  // Options that are `any` as a whole name no namespace tsc can see: name it in the type argument.
  await getI18n(loose); // error: TS2684 no default namespace: call getI18n({ ns:
  await getI18n<"shop">(loose);
  await getI18n({ ns: undefined }); // error: TS2684 BareCall<"no default namespace: call getI18n({ ns:
  const { t } = await getI18n({ ns: "shop" });
  return [t("title"), t("dash", { ns: "admin" })];
}

export function client(): string {
  // A bare hook: no default namespace.
  useI18n(); // error: TS2684 BareCall<"no default namespace: call useI18n(
  return useI18n("shop").t("cart.title", { count: 1 });
}

// `GetI18nOptions` names a namespace: there is no `default` to fall back to (K2 review item 6).
export const opts: GetI18nOptions = { locale: "en" }; // error: TS2322 Property 'ns' is missing
export const named: GetI18nOptions = { ns: "shop", locale: "en" };

// `bind` changes nothing about the namespace rule: no `ns`, no default namespace.
export async function bound(): Promise<string> {
  await getI18n({ locale: "en", bind: true }); // error: TS2684 BareCall<"no default namespace: call getI18n({ ns:
  // A misspelt namespace with `bind` (the NotDeclared arm takes `bind` too).
  await getI18n({ locale: "en", ns: "acount", bind: true }); // error: TS2322 Type '"acount"' is not assignable to type '"shop" | "admin"
  // @ts-expect-error `bind` is a boolean
  await getI18n({ locale: "en", ns: "shop", bind: "yes" });
  // @ts-expect-error `bind` needs `locale`
  await getI18n({ ns: "shop", bind: true });
  return (await getI18n({ locale: "en", ns: "shop", bind: true })).t("title");
}
