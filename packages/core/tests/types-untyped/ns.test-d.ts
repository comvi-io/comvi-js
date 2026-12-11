/**
 * Types without generated catalogs (an ungenerated project): `i18n.ns(name)` takes any namespace
 * name, a `string` variable too (B23). Checked by `tsc -p tsconfig.tests.json` (`pnpm typecheck`).
 */
import { createI18n } from "@comvi/core";

export function anyNamespace(name: string): string {
  const i18n = createI18n({ locale: "en" });
  const fromVariable: string = i18n.ns(name)("k");
  const fromLiteral: string = i18n.ns("not-declared-anywhere")("k", { n: 1 });
  // No `ns`, or any `string`: no restriction without catalogs (K2 review item 4).
  const bare: string = i18n.t("k") + i18n.t("k", { ns: name });
  return fromVariable + fromLiteral + bare;
}
