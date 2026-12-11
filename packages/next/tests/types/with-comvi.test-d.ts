// `withComvi(options)` always returns the function form of next.config, which Next calls with the
// phase (only `next dev` and `next build` generate): its result never types as a plain object
// config (a downstream plugin that spreads it would lose the config and the generation).
import type { NextConfig } from "next";
import { withComvi, type NextConfigFn, type WithComviOptions } from "../../src/plugin";

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

// A downstream plugin for an object config (it spreads what it gets).
declare const objectPlugin: (config: NextConfig) => NextConfig;

const plain = withComvi()({ reactStrictMode: true });
type _plain = Expect<Equal<typeof plain, NextConfigFn>>;
// @ts-expect-error -- the function form is not an object config.
objectPlugin(plain);
// @ts-expect-error -- the same for a plain assignment.
const asObject: NextConfig = plain;

const typed = withComvi({ types: { from: "./src/locales" } })({ reactStrictMode: true });
type _typed = Expect<Equal<typeof typed, NextConfigFn>>;

const wrapped = withComvi()(async () => ({ reactStrictMode: true }));
type _wrapped = Expect<Equal<typeof wrapped, NextConfigFn>>;

// An optional options value passed through (a config helper).
function configure(options?: WithComviOptions) {
  return withComvi(options);
}
const helped = configure()({ reactStrictMode: true });
type _helped = Expect<Equal<typeof helped, NextConfigFn>>;

export { asObject, helped, typed, wrapped };
