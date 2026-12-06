/**
 * Development only: the routing-aware names the root does not export. The development build of
 * both roots re-exports these, so an import of one from `@comvi/next` fails at its first use
 * with where it lives; the production build replaces this module with an empty one
 * (`vite.config.ts`), so the production roots have no such export at all. TypeScript already
 * rejects the import: the root's declarations (`root.ts`) do not name them.
 */
const moved = (name: string) => (): never => {
  throw new Error(
    `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation, not by @comvi/next: \`import { ${name} } from "@comvi/next/navigation"\` (the routed <I18nProvider> comes from there too)`,
  );
};

export const Link = moved("Link");
/** The opt-ins are `@comvi/next/navigation/extras`'s. */
const extra = (name: string) => (): never => {
  throw new Error(
    `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation/extras, not by @comvi/next: \`import { ${name} } from "@comvi/next/navigation/extras"\``,
  );
};

export const LocaleParams = extra("LocaleParams");
export const MapCookieRule = extra("MapCookieRule");
export const CanonicalPath = extra("CanonicalPath");
export const usePathname = moved("usePathname");
export const useLocalizedRouter = moved("useLocalizedRouter");
export const useSwitchLocalePath = moved("useSwitchLocalePath");
