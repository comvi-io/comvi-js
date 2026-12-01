/**
 * What a developer reads for a wrong namespace in a hook (K2): one diagnostic that names the wrong
 * value and the declared namespaces. Each line marked `// error: TSxxxx <text>` must get exactly
 * that (tooling/pin-diagnostics.mjs); the catalogs are declared in typed.test-d.tsx.
 */
import { useI18n } from "../../src";

declare const dyn: string;

export function Component() {
  useI18n("acount"); // error: TS2345 Argument of type '"acount"' is not assignable to parameter of type '"default" | "shop" | undefined'
  useI18n(dyn); // error: TS2345 Argument of type 'string' is not assignable to parameter of type '"default" | "shop" | undefined'
}
