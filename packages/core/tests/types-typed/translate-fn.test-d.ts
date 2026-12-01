/**
 * `TranslateFn<NS>`, the public type of a typed `t()` (C2): with no second argument it is the
 * instance's own `i18n.t` — a rich key renders `string | RichParts` and its tag handler gets the
 * parts — not a `t` that promises a `string` for every key. `pnpm test:types`
 * (tsconfig.test-types.json).
 */
import type { I18n, RichParts, TranslateFn } from "@comvi/core";

// The catalogs of this program are declared in namespaces.test-d.ts (`terms` is rich).

declare const t: TranslateFn<"default">;
declare const i18n: I18n;

export const rich: string | RichParts = t("terms", { link: (c) => c.join("") });
// @ts-expect-error a rich key may render parts, not only a string
export const text: string = t("terms", { link: (c) => c.join("") });
export const asT: TranslateFn<"default"> = i18n.t;
