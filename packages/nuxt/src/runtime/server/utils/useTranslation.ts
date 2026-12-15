import type { H3Event } from "h3";
import { getCookie, getHeader, getQuery } from "h3";
import { createI18n, type I18n, type NsArg, type RichParts } from "@comvi/core";
import {
  reporter,
  type BareCall,
  type NotDeclared,
  type NsOf,
  type TFor,
  type U2I,
} from "@comvi/core/internal";
import { config, options } from "#comvi/options";
import { resolveAcceptLanguage } from "#comvi/detection";
import { hosts } from "#comvi/hosts";
import { routing } from "#comvi/routing";
import { detectLocale } from "../../utils/detect";
import { extractLocaleFromPath } from "../../utils/locale-path";
import { track } from "../../utils/instances";
import { scoped } from "../../utils/catalog-scope";

// A Nitro route loads no Nuxt plugin: its reports name the package the app installed too.
reporter("@comvi/nuxt");

/**
 * The options of `useTranslation(event, options)`. `NS` is the namespace of `t()`: with
 * generated catalogs, a declared one, and `ns` is required unless it is `default` — so
 * `UseTranslationOptions<"shop">` names `shop` in every value of it. Where the catalogs declare no
 * `default`, `ns` is required in `UseTranslationOptions` too.
 */
export type UseTranslationOptions<NS extends string = "default"> = {
  /** Overrides detection; must be one of `comvi.locales`. */
  locale?: string;
} & ([NsOf] extends [never]
  ? {
      /** The namespace of `t()`; default `default`. */
      ns?: NS;
    }
  : [NS] extends ["default"]
    ? "default" extends NsOf
      ? {
          /** The namespace of `t()`; default `default`. A declared one. */
          ns?: NsArg<NS>;
        }
      : {
          /** The namespace of `t()`. Required: the generated catalogs declare no `default`. */
          ns: NsArg<string>;
        }
    : [U2I<NS>] extends [never]
      ? {
          /** A union `NS` (`useTranslation<"shop" | "admin">`): `t()` has one namespace. */
          ns: { "a namespace type argument names one namespace: the one passed": never };
        }
      : {
          /** The namespace of `t()`, `NS`. A declared one. */
          ns: NsArg<NS>;
        });

export interface UseTranslationResult<NS extends string = "default"> {
  /** `t()` of the namespace, in the request's locale. */
  t: TFor<NS, RichParts>;
  locale: string;
  dir: "ltr" | "rtl";
  /** The request's instance of that locale; ended with the request. */
  i18n: I18n;
}

/** The namespace `t()` reads: `default` for no `ns` or `ns: undefined`, else the name. */
type RouteNs<NS> = [NS] extends [undefined] ? "default" : Exclude<NS, undefined | NotDeclared>;

/** The `load(ns)` each server instance made, by namespace. */
const LOADS = new WeakMap<I18n, Map<string, Promise<Error | undefined>>>();

const KEY = "__comviByLocale";

/**
 * Translation in a Nitro route (auto-imported in `server/`).
 *
 * Locale: the `locale` option, then a locale prefix on the request path, then
 * `localeDetection.order` (the query parameter, the cookie, a configured header,
 * Accept-Language), then `defaultLocale` — the page's resolver, except that a prefixless
 * path is not read as the default locale (an API route has no prefix to omit).
 *
 * One instance per (request, locale), from the same `comvi` config and the same
 * `comvi.i18n.ts` factory, called with this `event`: a second call in the request gets the
 * same instance. The request's end destroys it (the module's Nitro plugin); a load still
 * in flight is aborted then. A failed load is reported through `onError` and throws: the
 * route fails instead of rendering a partial catalog.
 *
 * @example
 * ```ts
 * // server/api/hello.get.ts
 * export default defineEventHandler(async (event) => {
 *   const { t, locale } = await useTranslation(event);
 *   return { message: t("api.hello"), locale };
 * });
 * ```
 */
// With no `ns`, `t` reads `default`: a type error where the generated catalogs declare no
// `default` (`this`, TS2684, names what to pass). With `ns`, the type argument is the value's own
// (a declared namespace), so it cannot promise another namespace than the one `t` reads. One
// signature, not overloads: a misspelt `ns` reports one diagnostic naming the declared
// namespaces, not "No overload matches this call". `options` is required while `NS` is a named
// namespace: inferred from the optional form alone, the required one behind a deferred index.
export async function useTranslation<
  NS extends NsArg<string> | "default" | undefined | NotDeclared = "default",
>(
  this: 0 extends 1 & NS
    ? unknown // `ns` of type `any`: a namespace was passed
    : [NS] extends ["default"] | [undefined]
      ? BareCall<'no default namespace: call useTranslation(event, { ns: "<namespace>" })'>
      : unknown,
  event: H3Event,
  ...options: [NsOf] extends [never]
    ? [options?: UseTranslationOptions<RouteNs<NS>>]
    : [NS] extends ["default"] | [undefined]
      ? [options?: UseTranslationOptions<RouteNs<NS>>]
      : [NotDeclared] extends [NS]
        ? // `ns` is no declared name: the message lists the declared ones.
          [options: { locale?: string; ns: NsArg<string> }]
        : [options: [UseTranslationOptions<RouteNs<NS>>][NS extends unknown ? 0 : never]]
): Promise<UseTranslationResult<RouteNs<NS>>>;
export async function useTranslation<NS extends string = "default">(
  event: H3Event,
  { ns, locale }: { ns?: string; locale?: string } = {},
): Promise<UseTranslationResult<NS>> {
  const { locales, localeCookie } = routing;
  if (locale !== undefined && !locales.includes(locale)) {
    throw new RangeError(
      `[@comvi/nuxt] useTranslation: locale "${locale}" is not one of comvi.locales (${locales.join(", ")})`,
    );
  }
  const path = (event.path || "/").split("?")[0]!;
  const target =
    locale ??
    extractLocaleFromPath(path, locales, routing.localePrefixes) ??
    detectLocale(
      routing,
      {
        query: getQuery(event),
        cookie: localeCookie ? getCookie(event, localeCookie.name) : undefined,
        header: (name) => getHeader(event, name),
        // the locales of the request's host (`#comvi/hosts`: none without `comvi.domains`).
        scope: hosts?.request(
          routing,
          hosts.host((name) => getHeader(event, name)),
          "https:",
          "",
        ).scope,
      },
      resolveAcceptLanguage,
    ).locale;

  const context = event.context as Record<string, Map<string, I18n> | undefined>;
  const byLocale = (context[KEY] ||= new Map());
  let i18n = byLocale.get(target);
  if (!i18n) {
    const factory = options(event);
    // Each call of the loader runs in the catalog scope; one made inside it (this route serves
    // a catalog request) is refused before the app's loader runs.
    i18n = track(
      event,
      createI18n({
        ...config,
        locale: target,
        ...factory,
        ...(factory.loader && { loader: scoped(factory.loader) }),
      }),
    );
    byLocale.set(target, i18n);
  }
  const n = (ns || "default") as NS;
  // A failure is reported through `onError`, and fails the route too: a
  // server route's answer is not a page that can show a fallback, so a loader that does not work
  // in Nitro must not answer keys without a word.
  // Once per instance (a request and locale): a second call reads the first one's answer, a
  // failure included, as the core's own rule for a failed pair (asked for again only by an
  // explicit `i18n.load(ns)`).
  let loads = LOADS.get(i18n);
  if (!loads) LOADS.set(i18n, (loads = new Map()));
  let pending = loads.get(n);
  if (!pending) loads.set(n, (pending = i18n.load(n)));
  const failed = await pending;
  if (failed)
    throw Object.assign(
      new Error(
        `[@comvi/nuxt] useTranslation: the namespace "${n}" of "${i18n.locale}" failed to load: ${failed.message}`,
      ),
      { cause: failed },
    );
  return {
    t: i18n.ns(n as never) as UseTranslationResult<NS>["t"],
    locale: i18n.locale,
    dir: i18n.dir,
    i18n,
  };
}
