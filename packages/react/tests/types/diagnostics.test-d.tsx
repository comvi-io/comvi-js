/**
 * What a developer reads for a wrong namespace in a hook (K2): one diagnostic that names the wrong
 * value and the declared namespaces. Each line marked `// error: TSxxxx <text>` must get exactly
 * that (tooling/pin-diagnostics.mjs); the catalogs are declared in typed.test-d.tsx.
 */
import { useI18n } from "../../src";

declare const dyn: string;
declare const either: "default" | "shop";
 
declare const loose: any;

export function Component() {
  useI18n("acount"); // error: TS2345 Argument of type '"acount"' is not assignable to parameter of type '"default" | "shop" | undefined'
  // A union type argument or value is accepted (a check on it would make a generic wrapper's
  // `useI18n(ns)` a type error: tsc cannot decide it for a type parameter); its `t` takes only a
  // key every namespace of the union has, so it promises nothing the read lacks (K2 follow-up 1).
  useI18n<"default" | "shop">("shop").t("shared", { m: "x", n: 1 });
  useI18n<"default" | "shop">("shop").t("title"); // error: TS2345 '{ "a key every namespace it reads has": never; }'
  useI18n(either).t("cart.title", { count: 1 }); // error: TS2345 '{ "a key every namespace it reads has": never; }'
  // `any` passes, `undefined` reads `default` (K2 follow-ups 2, 3).
  useI18n(loose).t("title");
  useI18n(undefined).t("title");
  useI18n(dyn); // error: TS2345 Argument of type 'string' is not assignable to parameter of type '"default" | "shop" | undefined'
}
