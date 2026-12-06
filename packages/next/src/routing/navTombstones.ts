/**
 * Development only: the opt-ins `@comvi/next/navigation` does not export. The development build
 * of both of its builds re-exports these, so an import of one from `@comvi/next/navigation`
 * fails at its first use with where it lives; the production build replaces this module with an
 * empty one (`vite.config.ts`), as the root's `./tombstones`. TypeScript already rejects the
 * import: `navigationRoot.ts` does not name them.
 */
const moved = (name: string) => (): never => {
  throw new Error(
    `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation/extras, not by @comvi/next/navigation: \`import { ${name} } from "@comvi/next/navigation/extras"\``,
  );
};

export const CanonicalPath = moved("CanonicalPath");
export const MapCookieRule = moved("MapCookieRule");
export const LocaleParams = moved("LocaleParams");
