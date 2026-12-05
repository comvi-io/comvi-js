import { cache } from "react";
import type { I18n } from "@comvi/core";

/**
 * The request's locale for the server `useI18n()`, `useLocale()` and `<T>`: what React's
 * `cache()` keeps for one server render (one request). `getI18n()` writes it; the server hooks
 * read it. A page and its layout render independently (a client navigation renders the page
 * alone, and an async layout finishes after the page), so the cell is filled by the
 * `getI18n()` of the segment that renders the component, before it returns its elements. A
 * `"use cache"` function has a scope, and so a cell, of its own.
 */
export interface RequestI18n {
  /** The locale of this request's first `getI18n()` call. */
  l?: string;
  /** That call's instance getter: (locale, namespace key) → a request-cached promise. */
  g?: (locale: string, nss: string) => Promise<I18n>;
  /** Instances that have resolved, by namespace key: read without `use()`. */
  d: Map<string, I18n>;
  /** A server hook has read the cell. */
  u?: boolean;
  /**
   * A later `getI18n()` named another locale, or another `createGetI18n()` helper: the error
   * every server hook read throws from then on (the hooks read one locale per request).
   */
  x?: string;
}

export const request = cache((): RequestI18n => ({ d: new Map() }));

/**
 * `getI18n()`'s record of a call: the first one names the request's locale and helper. A later
 * one with another locale or helper never changes them: the hooks that read them already would
 * disagree with the ones that read after. If a server hook has read the cell, that call throws;
 * if none has, every later server hook read throws. So the hooks never render one locale where
 * the request asked for two: a request that renders two locales reads each with its own
 * `getI18n()`'s `t`.
 */
export const record = (locale: string, g: NonNullable<RequestI18n["g"]>): RequestI18n => {
  const r = request();
  if (r.l === undefined) {
    r.l = locale;
    r.g = g;
  } else if (r.l !== locale || r.g !== g) {
    r.x =
      r.l !== locale
        ? `[@comvi/next] this request called getI18n() for "${r.l}" and for "${locale}", and the server useI18n(), useLocale() and <T> read one locale per request: they cannot tell which one this component shows. In a request that renders two locales, read each with the t of its own getI18n() call, or render the hooks in a "use client" component under its provider`
        : `[@comvi/next] this request called the getI18n() of two createGetI18n() helpers, and the server useI18n(), useLocale() and <T> read one: they cannot tell which one this component uses. Call one helper's getI18n() in a request that uses them, or read with the t of each getI18n() call`;
    if (r.u) throw Error(r.x);
  }
  return r;
};
