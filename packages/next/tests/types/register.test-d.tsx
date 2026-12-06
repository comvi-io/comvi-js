// Lot C1-Next item C (routing contract 5.5): typed hrefs, opt-in. With the routing
// registered, a template href's `pathname` autocompletes the keys and `params` follow the
// key; any other string is still accepted (non-strict). Its own tsconfig
// (tsconfig.test-types-register.json): the augmentation is program-wide, and the other
// type tests pin the untyped project.
import { createGetPathname, defineRouting, getAlternates } from "@comvi/next";
import { Link, useLocalizedRouter } from "@comvi/next/navigation";
import type { HrefObject, HrefPathname, ParamsOf } from "../../src/routing/types";

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/about": { de: "/ueber-uns" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/docs/[...path]": {},
    "/shop/[[...path]]": {},
  },
});

declare module "@comvi/next" {
  interface Register {
    routing: typeof routing;
  }
}

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

// The keys are offered (and any string is still a pathname).
type _keys = Expect<
  Equal<
    Extract<HrefPathname, `/${string}`>,
    "/about" | "/blog/[slug]" | "/docs/[...path]" | "/shop/[[...path]]"
  >
>;
const _params: ParamsOf<"/blog/[slug]"> = { slug: "x" };
// @ts-expect-error -- a key's params are exactly its brackets'.
const _wrong: ParamsOf<"/blog/[slug]"> = { id: "x" };
const _rest: ParamsOf<"/shop/[[...path]]"> = {};

const getPathname = createGetPathname(routing);
getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params: { slug: "x" } } });
getPathname({ locale: "de", href: { pathname: "/docs/[...path]", params: { path: ["a"] } } });
getPathname({ locale: "de", href: { pathname: "/shop/[[...path]]", params: {} } });
// An optional catch-all key never requires params.
getPathname({ locale: "de", href: { pathname: "/shop/[[...path]]" } });
getPathname({ locale: "de", href: { pathname: "/about" } });
// Non-strict: a path that is not a key.
getPathname({ locale: "de", href: { pathname: "/elsewhere" } });
getPathname({ locale: "de", href: "/blog/[slug]" });
// @ts-expect-error -- a key with brackets needs its params.
getPathname({ locale: "de", href: { pathname: "/blog/[slug]" } });
// @ts-expect-error -- the parameter is `slug`.
getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params: { id: "x" } } });
// @ts-expect-error -- a catch-all takes a list.
getPathname({ locale: "de", href: { pathname: "/docs/[...path]", params: { path: "a" } } });

getAlternates(routing, { locale: "de", href: { pathname: "/blog/[slug]", params: { slug: "x" } } });
getAlternates(routing, { locale: "de", href: "/blog/x", params: { de: { slug: "hallo" } } });
// @ts-expect-error -- getAlternates checks the template too.
getAlternates(routing, { locale: "de", href: { pathname: "/blog/[slug]" } });

export function Component() {
  const router = useLocalizedRouter();
  router.push({ pathname: "/blog/[slug]", params: { slug: "x" } });
  router.replace(
    { pathname: "/blog/[slug]", params: { slug: "x" }, query: { a: "1" } },
    { locale: "de" },
  );
  router.prefetch({ pathname: "/about" });
  // @ts-expect-error -- push checks the template.
  router.push({ pathname: "/blog/[slug]" });
  const href: HrefObject<"/blog/[slug]"> = { pathname: "/blog/[slug]", params: { slug: "x" } };
  return (
    <>
      <Link href={href}>a</Link>
      <Link href={{ pathname: "/blog/[slug]", params: { slug: "x" } }}>b</Link>
      <Link href="/about">c</Link>
      {/* @ts-expect-error -- Link checks the template. */}
      <Link href={{ pathname: "/blog/[slug]" }}>d</Link>
    </>
  );
}
