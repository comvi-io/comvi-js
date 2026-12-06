import { cache } from "react";
import type { I18n } from "@comvi/core";

/**
 * The binding of the server `useI18n()`, `useLocale()` and `<T>`: what React's `cache()` keeps
 * for one server render (one request). Only a `getI18n({ locale, bind: true })` call writes it;
 * every other `getI18n()` call (a preview, a switcher, `generateMetadata`, another locale) leaves
 * it alone. A page and its layout render independently (a client navigation renders the page
 * alone), so each segment that renders the hooks binds before it returns its elements. A
 * `"use cache"` function has a scope, and so a binding, of its own.
 */
export interface RequestI18n {
  /** The bound locale. */
  l?: string;
  /** The helper of the binding calls (their instance getter). */
  g?: (locale: string, nss: string) => Promise<I18n>;
  /** The bound calls' instances that have resolved, by namespace key: what the hooks read. */
  d: Map<string, I18n>;
  /** The helper's own namespaces (its `namespaces` option, else `default`): a bare read's. */
  n?: readonly string[];
  /**
   * A conflicting binding: its locale, or `""` for a second helper. Every server hook read throws
   * from then on (the hooks' module words that error, so an app that never binds carries none).
   */
  x?: string;
}

export const request = cache((): RequestI18n => ({ d: new Map() }));

/**
 * A binding call: the first names the request's locale and helper; another of the same locale
 * and helper adds its namespaces. One of another locale or helper throws (and so does every
 * server hook read after it): the hooks render one locale, never the one that happened to bind.
 */
export const bind = (
  locale: string,
  g: NonNullable<RequestI18n["g"]>,
  n: readonly string[],
): RequestI18n => {
  const r = request();
  if (r.l === undefined) {
    r.l = locale;
    r.g = g;
    r.n = n;
  } else if (r.l !== locale || r.g !== g) {
    r.x = r.l !== locale ? locale : "";
    throw Error(
      `[@comvi/next] getI18n({ bind: true }) ${r.x ? `for "${locale}"` : "of a second createGetI18n() helper"} in a request bound to "${r.l}": bind the URL's locale only, with one helper; read others with the t of getI18n() without bind`,
    );
  }
  return r;
};
