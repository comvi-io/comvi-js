/**
 * `@comvi/next/navigation/extras`: the opt-in client components of the routed provider,
 * `<MapCookieRule>` and `<LocaleParams>`. One build serves both conditions:
 * each is a client module, so a Server Component that renders one gets its client reference.
 * They live outside `@comvi/next/navigation` because webpack's walk of the client references
 * follows every re-export of an entry a Server Component imports: in that barrel, an app that
 * rendered neither shipped both.
 */
export { MapCookieRule } from "./client/MapCookieRule";
export { LocaleParams } from "./routing/LocaleParams";
export type { LocaleParamsProps } from "./routing/LocaleParams";
