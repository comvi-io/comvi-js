/**
 * The instance's namespace arguments with generated catalogs (COM-209): a misspelt namespace
 * literal is a type error in `createI18n({ namespaces })`, `i18n.load()`, `i18n.add()` and
 * `i18n.has(key, { ns })`, as it is in `i18n.ns()`; a name held in a `string` (from a URL, a
 * route param) is accepted in all of them without a cast. Checked by `pnpm test:types`
 * (tsconfig.test-types.json): every `@ts-expect-error` must fire, every other line compile.
 */
import { createI18n, type Tag } from "@comvi/core";

declare module "@comvi/core" {
  interface Catalogs {
    default: { title: never; greeting: { name: string }; terms: { link: Tag } };
    shop: { "cart.title": { count: number } };
  }
}

declare const fromUrl: string;

export const i18n = createI18n({ locale: "en", namespaces: ["default", "shop"] });
createI18n({ locale: "en", namespaces: [fromUrl] });
createI18n({ locale: "en", namespaces: [fromUrl, "shop"] });
const names: string[] = [fromUrl];
createI18n({ locale: "en", namespaces: names });
// @ts-expect-error a misspelt namespace in the `namespaces` option
createI18n({ locale: "en", namespaces: ["acount"] });
// @ts-expect-error one misspelt namespace among declared ones
createI18n({ locale: "en", namespaces: ["default", "acount"] });

export const loads = [i18n.load("shop"), i18n.load("default"), i18n.load(fromUrl)];
// @ts-expect-error a misspelt namespace in load()
void i18n.load("acount");

i18n.add("en", { "cart.title": "Cart" }, "shop");
i18n.add("en", { title: "Title" });
i18n.add("en", { x: "y" }, fromUrl);
// @ts-expect-error a misspelt namespace in add()
i18n.add("en", { x: "y" }, "acount");

export const has = [
  i18n.has("title"),
  i18n.has("cart.title", { ns: "shop" }),
  i18n.has("title", { ns: fromUrl, locale: "de", fallback: false }),
];
// @ts-expect-error a misspelt namespace in has()
i18n.has("title", { ns: "acount" });

// i18n.ns(): a declared name gives its keys, a `string` the loose t of an unknown namespace.
export const shopTitle: string = i18n.ns("shop")("cart.title", { count: 1 });
// @ts-expect-error a misspelt namespace in ns()
export const typo = i18n.ns("acount");
// After the argument's error, the returned t is still callable: ONE error per mistake, on the
// name (it was `never` — a second, "not callable" TS2349 on the call).
export const afterTypo: string = typo("title");
// @ts-expect-error it still checks keys: one no namespace has
typo("nope");
