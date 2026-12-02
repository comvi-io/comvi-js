// Lot C1-Next fix round item 8: the public names a user needs, and no more. A wrapper of
// `<Link>` and of the router is typed with `LocalizedLinkProps` and `Href`; the translated
// values with `LocaleParamsValue` (one name), the component's props with `LocaleParamsProps`;
// `getAlternates`'s `params` take the routing's locales only.
import { defineRouting, getAlternates, Link, LocaleParams, useLocalizedRouter } from "@comvi/next";
import type {
  AlternatesOptions,
  Href,
  LocaleParamsProps,
  LocaleParamsValue,
  LocalizedLinkProps,
} from "@comvi/next";
// The internal names are not exported from the root.
// @ts-expect-error -- not a public name
import type { ParamValues as _ParamValues } from "@comvi/next";
// @ts-expect-error -- not a public name
import type { HrefPathname as _HrefPathname } from "@comvi/next";
// @ts-expect-error -- not a public name
import type { HrefObject as _HrefObject } from "@comvi/next";
// @ts-expect-error -- not a public name
import type { ParamsOf as _ParamsOf } from "@comvi/next";
// @ts-expect-error -- not a public name: no prop or option takes it (release review R)
import type { ProviderCatalogs as _ProviderCatalogs } from "@comvi/next";
// @ts-expect-error -- not a public name: a wrapper types its options with LocalizedNavigateOptions
import type { NextNavigateOptions as _NextNavigateOptions } from "@comvi/next";
// @ts-expect-error -- not a public name: a wrapper types its options with LocalizedPrefetchOptions
import type { NextPrefetchOptions as _NextPrefetchOptions } from "@comvi/next";

export function MyLink(props: LocalizedLinkProps) {
  return <Link {...props} className="my" />;
}
export function useGo() {
  const router = useLocalizedRouter();
  return (href: Href) => router.push(href);
}
export function MyParams(props: LocaleParamsProps) {
  return <LocaleParams {...props} />;
}
const values: LocaleParamsValue = { de: { slug: "hallo" } };

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
});
getAlternates(routing, { locale: "de", href: "/blog/x", params: { de: { slug: "y" } } });
// @ts-expect-error -- fr is not a locale of this routing
getAlternates(routing, { locale: "de", href: "/blog/x", params: { fr: { slug: "y" } } });
const _options: AlternatesOptions = { locale: "de", href: "/x", params: values };
