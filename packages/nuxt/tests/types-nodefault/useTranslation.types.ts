/**
 * `useTranslation()` where the generated catalogs declare no `default`: with no `ns` it is a type
 * error (it would await a `default` that does not exist); a named namespace is the way.
 * `pnpm test:types` (tsconfig.test-types-nodefault.json): each line marked `// error: TSxxxx <text>` gets that
 * diagnostic (tooling/pin-diagnostics.mjs), every other line compiles.
 */
import type { H3Event } from "h3";
import {
  useTranslation,
  type UseTranslationOptions,
} from "../../src/runtime/server/utils/useTranslation";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never };
    admin: { dash: never };
  }
}

 
declare const loose: any;

export async function route(event: H3Event): Promise<string[]> {
  // No `ns`: no default namespace; the message names what to pass.
  await useTranslation(event); // error: TS2684 BareCall<"no default namespace: call useTranslation(event, { ns:
  // No `ns` with the locale only.
  await useTranslation(event, { locale: "en" }); // error: TS2684 BareCall<"no default namespace: call useTranslation(event, { ns:
  // A misspelt namespace: one diagnostic, naming the declared ones.
  await useTranslation(event, { ns: "acount" }); // error: TS2322 Type '"acount"' is not assignable to type '"shop" | "admin"
  // `any` passes (K2 follow-up 2); `ns: undefined` would read a `default` that does not exist.
  await useTranslation(event, { ns: loose });
  // Options that are `any` as a whole name no namespace tsc can see: name it in the type argument.
  await useTranslation(event, loose); // error: TS2684 no default namespace: call useTranslation(event, { ns:
  await useTranslation<"shop">(event, loose);
  await useTranslation(event, { ns: undefined }); // error: TS2684 BareCall<"no default namespace: call useTranslation(event, { ns:
  const { t } = await useTranslation(event, { ns: "shop" });
  return [t("title"), t("dash", { ns: "admin" })];
}

// `UseTranslationOptions` names a namespace: there is no `default` to fall back to.
export const opts: UseTranslationOptions = { locale: "en" }; // error: TS2322 Property 'ns' is missing
export const named: UseTranslationOptions = { ns: "shop", locale: "en" };
