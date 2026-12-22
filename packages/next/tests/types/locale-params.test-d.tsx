import type { ComponentProps } from "react";
import { describe, expectTypeOf, it } from "vitest";
import type { LocaleParamsValue } from "../../src/routing/types";
import { LocaleParams, type LocaleParamsProps } from "../../src/navigationExtras";

describe("<LocaleParams>'s types", () => {
  it("without children: as before", () => {
    expectTypeOf<LocaleParamsProps["value"]>().toEqualTypeOf<LocaleParamsValue>();
    expectTypeOf<ComponentProps<typeof LocaleParams>>().toEqualTypeOf<LocaleParamsProps>();
    const empty: (props: LocaleParamsProps) => null = LocaleParams;
    void empty;
  });
  it("around a switcher: `value` can be null or undefined", () => {
    void (<LocaleParams value={undefined}>x</LocaleParams>);
    void (<LocaleParams value={null}>x</LocaleParams>);
    // @ts-expect-error -- without children the values are required
    void (<LocaleParams value={null} />);
  });
});
