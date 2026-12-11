/**
 * `readMessage` reads a plural's `offset:` with a copy of core's rule (`icu.ts` OFFSET):
 * core's observer does not report it. Each case renders through core and compares the
 * offset core applied (`#` prints the value minus it) with the one the reader recorded,
 * so a change of core's rule fails here.
 */
import { describe, expect, it } from "vitest";
import { compile } from "../../core/src/compile/cache";
import { readMessage } from "../src/index";

const VALUE = 10;

/** The offset core applies to `{n, plural, <header> other {#}}`, from what it renders. */
function coreOffset(template: string): number {
  const compiled = compile(template, "k");
  if (typeof compiled === "string") throw new Error("not compiled");
  return VALUE - Number(String(compiled({ n: VALUE }, "en", { r: () => undefined })));
}

describe("offset: parity with core", () => {
  it.each([
    ["offset:1", 1],
    ["offset: 1", 1],
    ["offset:+1", 1],
    ["offset:1e0", 1],
    ["offset:2.5", 2.5],
    ["offset:0", 0],
    ["", 0],
  ])("{n, plural, %s other {#}}: core applies %d, the reader records it", (header, expected) => {
    const template = `{n, plural, ${header} other {#}}`;
    expect(coreOffset(template)).toBe(expected);
    expect(readMessage(template).choices[0].offset ?? 0).toBe(expected);
  });
});
