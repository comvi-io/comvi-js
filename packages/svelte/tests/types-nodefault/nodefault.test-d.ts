/**
 * A project whose generated catalogs declare no `default` namespace (catalogs.d.ts).
 * `pnpm test:types` (tsconfig.test-types-nodefault.json): every `@ts-expect-error` must fire,
 * every other line compile. Templates: tests/templates-nodefault (svelte-check).
 *
 * A bare `useI18n()` is a type error: it would hold, load and wait for a `default` that does not
 * exist. `useI18n("shop")` is the way; its `t` reads another namespace with `{ ns }` (no rich
 * key, as in any project).
 */
import { useI18n } from "../../src";

 
declare const loose: any;

export function setup() {
  // A bare hook: no default namespace; the message names what to call.
  useI18n(); // error: TS2684 BareCall<"no default namespace: call useI18n(
  // `undefined` reads `default`, which does not exist.
  useI18n(undefined); // error: TS2345 Argument of type 'undefined' is not assignable to parameter of type '"shop" | "admin"'
  // A misspelt namespace names the declared ones.
  useI18n("acount"); // error: TS2345 Argument of type '"acount"' is not assignable to parameter of type '"shop" | "admin"'
  // `any` passes (K2 follow-up 2).
  useI18n(loose).t("title", { ns: "shop" });
  const { t } = useI18n("shop");
  const a: string = t("title");
  const b: string = t("cart.title", { count: 1 });
  const c: string = t("dash", { ns: "admin" });
  // @ts-expect-error a key of another namespace
  t("dash");
  // @ts-expect-error a rich key is <T>'s: the error is on the key (the handler is fine)
  t("terms", { link: () => "" });
  return [a, b, c];
}
