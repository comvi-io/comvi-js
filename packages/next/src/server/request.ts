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
  /** That call's helper (its instance getter): a second helper's call is an error of the hooks. */
  g?: (locale: string, nss: string) => Promise<I18n>;
  /** Instances that have resolved, by namespace key: what the server hooks read. */
  d: Map<string, I18n>;
  /** The locale those instances had when they resolved: a later `setLocale()` on one is an error. */
  k?: string;
  /** The helper's own namespaces (its `namespaces` option, else `default`): a bare read's. */
  n?: readonly string[];
  /**
   * A later `getI18n()` named another locale (that locale) or another `createGetI18n()` helper
   * (`""`): every server hook read throws from then on (the hooks read one locale per request).
   */
  x?: string;
  /** Set by the first server hook read: the message of that error (`hooks.ts`). */
  u?: (r: RequestI18n) => string;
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
export const record = (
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
    if (r.u) throw Error(r.u(r));
  }
  return r;
};
