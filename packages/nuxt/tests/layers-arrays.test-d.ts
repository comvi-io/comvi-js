/**
 * Fix round S1: every array-valued `comvi` option, at any depth, is in `ARRAY_OPTIONS` (the list
 * `layers.test.ts` walks: each one set in two layers is `layer_merge`). A new array option in
 * `NuxtI18nOptions` fails this type test until it is listed there.
 */
import { describe, expectTypeOf, it } from "vitest";
import type { NuxtI18nOptions } from "../src/types";
import type { ARRAY_OPTIONS } from "./layers.test";

/** Dotted paths of the array-valued fields (data maps with free keys are not descended). */
type ArrayPaths<T, P extends string = ""> = {
  [K in keyof T & string]-?: Extract<NonNullable<T[K]>, readonly unknown[]> extends never
    ? Exclude<Extract<NonNullable<T[K]>, object>, (...a: never[]) => unknown> extends infer O
      ? [O] extends [never]
        ? never
        : string extends keyof O
          ? never
          : ArrayPaths<O, `${P}${K}.`>
      : never
    : `${P}${K}`;
}[keyof T & string];

describe("ARRAY_OPTIONS lists every array option", () => {
  it("equals the array paths of NuxtI18nOptions", () => {
    expectTypeOf<(typeof ARRAY_OPTIONS)[number]>().toEqualTypeOf<ArrayPaths<NuxtI18nOptions>>();
  });
});
