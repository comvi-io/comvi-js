// `hasLocale(locales, locale)` takes what a page has in hand: a param (`string | undefined`) or
// `searchParams.get()` (`string | null`), and narrows it to the locale union.
import { defineRouting, hasLocale } from "@comvi/next";

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });

declare const fromSearchParams: string | null;
declare const fromParam: string | undefined;
declare const fromSegment: string;

if (hasLocale(routing.locales, fromSearchParams)) {
  type _search = Expect<Equal<typeof fromSearchParams, "en" | "de">>;
}
if (hasLocale(routing.locales, fromParam)) {
  type _param = Expect<Equal<typeof fromParam, "en" | "de">>;
}
if (hasLocale(routing.locales, fromSegment)) {
  type _segment = Expect<Equal<typeof fromSegment, "en" | "de">>;
}
if (!hasLocale(routing.locales, fromSearchParams)) {
  type _rest = Expect<Equal<typeof fromSearchParams, string | null>>;
}

// @ts-expect-error -- a number is not a locale.
hasLocale(routing.locales, 1);
