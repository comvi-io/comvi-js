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

export function setup() {
  // @ts-expect-error a bare hook: no default namespace (TS2684 names what to call)
  useI18n();
  // @ts-expect-error `undefined` reads `default`, which does not exist
  useI18n(undefined);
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
