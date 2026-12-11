/**
 * The server helper with generated catalogs (COM-209): the `namespaces` option of
 * `createGetI18n()` takes declared names or a `string`, as core's `createI18n()` does.
 * Checked by `pnpm test:types` (tsconfig.test-types-typed.json).
 */
import { createGetI18n } from "@comvi/next";

declare module "@comvi/next" {
  interface Catalogs {
    default: { title: never; greeting: { name: string } };
    shop: { "cart.title": { count: number } };
    admin: { dash: never };
  }
}

declare const fromUrl: string;
const routing = { locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC" } as const;

export const getI18n = createGetI18n({ ...routing, namespaces: ["default", "shop"] });
createGetI18n({ ...routing, namespaces: [fromUrl] });
// @ts-expect-error a misspelt namespace in the `namespaces` option
createGetI18n({ ...routing, namespaces: ["acount"] });
// @ts-expect-error beside a `string`, the literal is still checked
createGetI18n({ ...routing, namespaces: [fromUrl, "shpo"] });
