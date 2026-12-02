/**
 * The instance's namespace arguments with generated catalogs. `pnpm test:types`
 * (tsconfig.test-types.json): every `@ts-expect-error` must fire, every other line compile.
 *
 * COM-209: a misspelt namespace literal — alone, in a union, or at any position of an array —
 * is a type error in `createI18n({ namespaces })`, `i18n.load()`, `i18n.add()` and
 * `i18n.has(key, { ns })`; a name of no finite set (a `string` from a URL, an open template
 * `` `page-${string}` ``, a branded string) passes in all of them without a cast. Inherent holes
 * (no type sees the spelling): options typed separately as `I18nOptions` or checked with
 * `satisfies I18nOptions`, and an array whose elements have widened to `string`.
 */
import { createI18n, type I18nOptions, type RichParts, type Tag } from "@comvi/core";

declare module "@comvi/core" {
  interface Catalogs {
    default: {
      title: never;
      greeting: { name: string };
      terms: { link: Tag };
      shared: { m: string };
    };
    shop: { "cart.title": { count: number }; shared: { n: number }; only: never };
  }
}

declare const fromUrl: string;
declare const slug: string;
declare const branded: string & { readonly brand: unique symbol };
declare const valid: "default" | "shop";
declare const withTypo: "shop" | "acount";

// The `namespaces` option: each position of the array is checked.
export const i18n = createI18n({ locale: "en", namespaces: ["default", "shop"] });
createI18n({ locale: "en", namespaces: [fromUrl] });
createI18n({ locale: "en", namespaces: [fromUrl, "shop"] });
createI18n({ locale: "en", namespaces: [`page-${slug}`, branded] });
createI18n({ locale: "en", namespaces: ["default", "shop"] as const });
createI18n({ locale: "en", namespaces: [valid] });
const names: string[] = [fromUrl];
createI18n({ locale: "en", namespaces: names });
const frozen: readonly string[] = names;
createI18n({ locale: "en", namespaces: frozen });
// @ts-expect-error a misspelt namespace in the `namespaces` option
createI18n({ locale: "en", namespaces: ["acount"] });
// @ts-expect-error one misspelt namespace among declared ones
createI18n({ locale: "en", namespaces: ["default", "acount"] });
// @ts-expect-error beside a `string`, the literal is still checked
createI18n({ locale: "en", namespaces: [fromUrl, "shpo"] });
// @ts-expect-error in an `as const` array too
createI18n({ locale: "en", namespaces: [fromUrl, "shpo"] as const });
// @ts-expect-error a union with a typo
createI18n({ locale: "en", namespaces: [withTypo] });
// The inherent holes: once options are typed `I18nOptions`, the spelling is a `string`.
const shared: I18nOptions = { locale: "en", namespaces: ["shpo"] };
createI18n(shared);
createI18n({ locale: "en", namespaces: ["shpo"] } satisfies I18nOptions);

export const loads = [
  i18n.load("shop"),
  i18n.load("default"),
  i18n.load(fromUrl),
  i18n.load(`page-${slug}`),
  i18n.load(branded),
  i18n.load(valid),
];
// @ts-expect-error a misspelt namespace in load()
void i18n.load("acount");
// @ts-expect-error a union with a typo in load()
void i18n.load(withTypo);

i18n.add("en", { "cart.title": "Cart" }, "shop");
i18n.add("en", { title: "Title" });
i18n.add("en", { x: "y" }, fromUrl);
i18n.add("en", { x: "y" }, `page-${slug}`);
// @ts-expect-error a misspelt namespace in add()
i18n.add("en", { x: "y" }, "acount");

export const has = [
  i18n.has("title"),
  i18n.has("cart.title", { ns: "shop" }),
  i18n.has("title", { ns: fromUrl, locale: "de", fallback: false }),
  i18n.has("title", { ns: `page-${slug}` }),
];
// @ts-expect-error a misspelt namespace in has()
i18n.has("title", { ns: "acount" });

// i18n.ns(): a declared name gives its keys; a `string` is no declared name.
export const shopTitle: string = i18n.ns("shop")("cart.title", { count: 1 });
// @ts-expect-error a `string` is no declared namespace for ns(), whose t is typed by the name
i18n.ns(fromUrl);
// @ts-expect-error a misspelt namespace in ns()
export const typo = i18n.ns("acount");
// After the argument's error the returned t is callable (not `never`): it takes a key of EVERY
// declared namespace, since the name is unknown.
export const afterTypo: string = typo("shared", { m: "x", n: 1 });
// @ts-expect-error a key one namespace lacks
typo("title");

// A union-valued `ns` (item 3) is refused: the key and the params are checked against ONE catalog,
// and which one the call reads is not known. (Checking every member instead measured +21 %
// instantiations per call; the refusal can be loosened later.) Per namespace, name it.
declare const either: "default" | "shop";
// @ts-expect-error a union-valued ns, even for a key both namespaces have
i18n.t("shared", { ns: either, m: "x", n: 1 });
// @ts-expect-error a union-valued ns and a key one of them lacks
i18n.t("title", { ns: either });
export const perNs: string =
  either === "shop"
    ? i18n.t("shared", { ns: either, n: 1 })
    : i18n.t("shared", { ns: either, m: "x" });
// A single namespace: as ever.
export const one: string = i18n.t("only", { ns: "shop" });
export const parts: string | RichParts = i18n.t("terms", { link: (c) => c.join("") });

// The exported `<T>`'s props (TComponentFor): a union-valued `ns` errs on the key.
import type { TComponentFor } from "@comvi/core/internal";
declare const TT: TComponentFor<string>;
export const one2 = TT({ i18nKey: "only", ns: "shop" });
// @ts-expect-error a union-valued ns on <T>
TT({ i18nKey: "shared", ns: either, m: "x", n: 1 });
