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

// The names an app types a wrapper with are the root's; the machinery the bindings' declarations
// are built from is `@comvi/core/internal`'s (release review R).
import type { Catalogs, KeysOf, NsArg, ParamsFor, Tag, TagChildren } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { Args as _Args } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { BoundTFor as _BoundTFor } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { CoreUntypedParams as _CoreUntypedParams } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { NsName as _NsName } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { OutOf as _OutOf } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { TComponentFor as _TComponentFor } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { UntypedT as _UntypedT } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { NsOf as _NsOf } from "@comvi/core";
// @ts-expect-error -- machinery: @comvi/core/internal
import type { TFor as _TFor } from "@comvi/core";

export type Wrapper = [
  Catalogs,
  KeysOf["default"],
  NsArg<"default">,
  ParamsFor<"default", "terms">,
  Tag,
  TagChildren,
];
