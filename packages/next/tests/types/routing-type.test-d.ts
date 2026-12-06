// Routing contract 2.1 / F5: `Routing<T, P>` is what `defineRouting` returns and what
// every public function takes, instead of `Required<RoutingConfig<T>>` (whose every new
// optional option would have become a required field for a hand-built object).
import { createGetPathname, defineRouting, getAlternates } from "@comvi/next";
import { useLocalizedRouter } from "@comvi/next/navigation";
import type { Pathnames, Routing } from "@comvi/next";
import { createMiddleware } from "../../src/middleware/createMiddleware";

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" } },
});

// `const` inference: the locales are a union, the map keeps its literal keys.
type _locales = Expect<Equal<(typeof routing)["locales"], readonly ("en" | "de")[]>>;
type _default = Expect<Equal<(typeof routing)["defaultLocale"], "en" | "de">>;
type _keys = Expect<Equal<keyof (typeof routing)["pathnames"], "/about">>;
const _isRouting: Routing<"en" | "de"> = routing;
const _widens: Routing = routing;

// @ts-expect-error -- the default locale must be one of the locales.
defineRouting({ locales: ["en", "de"], defaultLocale: "fr" });
// @ts-expect-error -- a pathnames locale must be one of the locales.
defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames: { "/a": { fr: "/b" } } });

// A hand-built Routing needs only the fields every routing has; options added in a
// later release are optional, so this keeps compiling.
const handBuilt: Routing<"en"> = {
  locales: ["en"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  localeCookie: "comvi_locale",
  pathnames: {},
};
createGetPathname(handBuilt);
getAlternates(handBuilt, { locale: "en", href: "/" });
const _p: Pathnames<"en"> = { "/a": { en: "/b" } };

// The documented spread into the middleware stays valid.
createMiddleware({ ...routing, localeDetection: { queryParam: "lang" } });

// Router methods take an options object; the positional locale is gone.
function Component() {
  const router = useLocalizedRouter();
  router.push("/about", { locale: "de", scroll: false });
  router.replace("/about", { locale: "de" });
  router.prefetch("/about", { locale: "de" });
  router.push("/about");
  // @ts-expect-error -- the locale goes in the options object: push(href, { locale }).
  router.push("/about", "de");
  // @ts-expect-error -- replace(href, { locale }).
  router.replace("/about", "de");
  // @ts-expect-error -- prefetch(href, { locale }).
  router.prefetch("/about", "de");
  return null;
}
void Component;

// `canonical` is optional (review item 14): a page switched off in the requested locale
// (a later 0.8 release) returns no canonical; a consumer must already handle that.
const alternates = getAlternates(routing, { locale: "de", href: "/about" });
// @ts-expect-error -- possibly undefined.
alternates.canonical.toUpperCase();
alternates.canonical?.toUpperCase();

// Next's own options pass through (review item 15): prefetch's `onInvalidate` and `kind`,
// push's `scroll` (and on Next 16, `transitionTypes`).
function Prefetching() {
  const router = useLocalizedRouter();
  router.prefetch("/about", { locale: "de", onInvalidate: () => {} });
  return null;
}
void Prefetching;

// Lot C1 fix (BLOCKER): without a Register an object href's `params` are optional, whatever
// its pathname (a bracketed pathname that is not a key is a literal path).
const getPathnameUntyped = createGetPathname(routing);
getPathnameUntyped({ locale: "de", href: { pathname: "/x/[y]" } });
getPathnameUntyped({ locale: "de", href: { pathname: "/x/[y]", params: { y: "1" } } });
getPathnameUntyped({ locale: "de", href: { pathname: "/files/[x]", query: { a: "1" } } });
