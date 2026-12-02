/**
 * The core's user-facing types are this package's own exports (one package per app): the same
 * types as the core's, so a wrapper typed with them takes what the core's `t` takes.
 */
import type { KeysOf, ParamsFor, RichParts, TranslateFn } from "../../src/module";
import type * as Core from "@comvi/core";

type Equal<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;
type Ns = keyof KeysOf;

export const coreTypes: [
  Equal<KeysOf, Core.KeysOf>,
  Equal<RichParts, Core.RichParts>,
  Equal<TranslateFn<Ns>, Core.TranslateFn<Ns>>,
  Equal<ParamsFor<Ns, KeysOf[Ns]>, Core.ParamsFor<Ns, Core.KeysOf[Ns]>>,
] = [true, true, true, true];
