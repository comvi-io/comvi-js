/**
 * A wrapper's `t` is typed `UseI18n<NS>["t"]`, the binding's own `t`. The core's `TranslateFn` is
 * not re-exported: a rich key renders the core's parts through it, not the binding's elements, so
 * a wrapper typed with it would compile and be wrong at run time. `KeysOf` and `ParamsFor` are the
 * core's own.
 */
import type { KeysOf, ParamsFor, UseI18n } from "../../src/module";
import type * as Core from "@comvi/core";
// @ts-expect-error -- not re-exported: a wrapper's `t` is `UseI18n<NS>["t"]`
import type { TranslateFn as _TranslateFn } from "../../src/module";
// @ts-expect-error -- not re-exported: the binding renders its own elements
import type { RichParts as _RichParts } from "../../src/module";

type Equal<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;
type Ns = keyof KeysOf;

export const coreTypes: [
  Equal<KeysOf, Core.KeysOf>,
  Equal<ParamsFor<Ns, KeysOf[Ns]>, Core.ParamsFor<Ns, Core.KeysOf[Ns]>>,
  // the binding's `t` is not the core's
  Equal<UseI18n<Ns>["t"], Core.TranslateFn<Ns>>,
] = [true, true, false];
