import type { detect as Detect, persist as Persist } from "@comvi/core/plugins";
import type { devtools as Devtools } from "@comvi/core/devtools";

/**
 * The server build of the root's browser plugins. They read and write the browser (the URL,
 * cookies, storage, the extension): a Server Component that calls one gets this error, not an
 * `undefined` call. Give them to the browser instance: `<I18nClientOptions plugins>` in a
 * `"use client"` module.
 */
const browserOnly = (name: string, call: string) => (): never => {
  throw Error(
    `[@comvi/next] ${name}() runs in the browser, not in a Server Component: pass it in <I18nClientOptions plugins={[${call}]}> from a "use client" module`,
  );
};

/** `detect()` is not for Next.js at all: the locale is the URL's, detected in middleware. */
export const detect: typeof Detect = (): never => {
  throw Error(
    '[@comvi/next] detect() is not supported in Next.js: the locale is the URL\'s, detected in middleware (`createMiddleware({ ...routing, localeDetection })`). persist() and devtools() go in <I18nClientOptions plugins> from a "use client" module',
  );
};
export const persist: typeof Persist = browserOnly("persist", "persist()");
export const devtools: typeof Devtools = browserOnly("devtools", "devtools()");

/**
 * The client-only names in the server build: a Server Component that imports one gets this
 * error at its call, not the bundler's guess ("Did you mean to import createI18n?") or a minified
 * `(0, d.useI18n) is not a function`. The types are the root's own (one declaration file).
 */
const client =
  (name: string, what = "Client Component hook", fix = "read with getI18n()") =>
  (): never => {
    throw Error(
      `[@comvi/next] \`${name}\` is a ${what}: add "use client" at the top of this file, or ${fix} in a Server Component`,
    );
  };
export const useI18n = client("useI18n");
export const useLocale = client("useLocale");
export const useFormat = client("useFormat");
export const useLocalizedRouter = client("useLocalizedRouter");
export const usePathname = client("usePathname");
export const useSwitchLocalePath = client("useSwitchLocalePath");
export const T = client("<T>", "Client Component", "use the t of getI18n()");
