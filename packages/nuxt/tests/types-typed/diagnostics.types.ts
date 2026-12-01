/**
 * What a developer reads for a wrong namespace in a Nitro route (K2): one diagnostic per call,
 * that names the wrong value and the allowed names — never "No overload matches this call".
 * Each line marked `// error: TSxxxx <text>` must get exactly that (tooling/pin-diagnostics.mjs).
 * The catalogs are declared in useTranslation.test-d.ts.
 */
import type { H3Event } from "h3";
import { useTranslation } from "../../src/runtime/server/utils/useTranslation";

declare const maybe: "shop" | undefined;
 
declare const loose: any;

export async function route(event: H3Event): Promise<void> {
  await useTranslation(event, { ns: "acount" }); // error: TS2322 Type '"acount"' is not assignable to type '"default" | "shop" | "admin"
  await useTranslation(event, { ns: "x" as string }); // error: TS2322 Type 'string' is not assignable to type '"default" | "shop" | "admin"
  await useTranslation(event, { ns: maybe }); // error: TS2322 Type 'undefined' is not assignable to type
  // A union type argument wider than the value (K2 follow-up 1).
  await useTranslation<"shop" | "admin">(event, { ns: "shop" }); // error: TS2322 a namespace type argument names one namespace: the one passed
  // `any` passes (follow-up 2); `ns: undefined` reads `default` (follow-up 3).
  await useTranslation(event, { ns: loose });
  await useTranslation(event, loose);
  (await useTranslation(event, { ns: undefined })).t("title");
}
