/**
 * What a developer reads for a wrong namespace on the server (K2): one diagnostic per call, that
 * names the wrong value and the allowed names — never "No overload matches this call". Each line
 * marked `// error: TSxxxx <text>` must get exactly that (tooling/pin-diagnostics.mjs); the
 * catalogs are in namespaces.test-d.ts.
 */
import type { GetI18n } from "@comvi/next";

declare const getI18n: GetI18n;
declare const maybe: "shop" | undefined;
 
declare const loose: any;

export async function server(): Promise<void> {
  await getI18n({ ns: "acount" }); // error: TS2322 Type '"acount"' is not assignable to type '"default" | "shop" | "admin"
  await getI18n({ ns: ["shop", "acount"] }); // error: TS2322 Type '"acount"' is not assignable to type '"default" | "shop" | "admin"'
  await getI18n({ ns: ["acount", "shop"] }); // error: TS2322 Type '"acount"' is not assignable to type '"default" | "shop" | "admin"
  await getI18n({ ns: "x" as string }); // error: TS2322 Type 'string' is not assignable to type '"default" | "shop" | "admin"
  await getI18n({ ns: maybe }); // error: TS2322 Type 'undefined' is not assignable to type
  // A union type argument wider than the value (K2 follow-up 1); its ns list stays.
  await getI18n<"shop" | "admin">({ ns: "shop" }); // error: TS2322 a union type argument takes an ns list of those namespaces
  await getI18n<"shop" | "admin">({ ns: ["shop", "admin"] });
  // `any` passes (follow-up 2); `ns: undefined` reads `default` (follow-up 3).
  await getI18n({ ns: loose });
  await getI18n(loose);
  (await getI18n({ ns: undefined })).t("title");
}
