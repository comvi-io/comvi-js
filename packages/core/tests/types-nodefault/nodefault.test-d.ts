/**
 * A project whose generated catalogs declare no `default` namespace (N1). There is no namespace
 * a bare key could mean, so `i18n.t()` takes a key only with `{ ns }` and checks it against that
 * namespace's keys, `ns` required; with no `ns` the KEY errs, and the message says what to do.
 * tests/types-nodefault/check.mjs: a line marked `// error: TSxxxx <text>` must get exactly that
 * diagnostic, containing <text>; every other line must compile.
 */
import { createI18n, type RichParts, type Tag } from "@comvi/core";

declare module "@comvi/core" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number }; terms: { link: Tag } };
    admin: { dash: never };
  }
}

const i18n = createI18n({ locale: "en", namespaces: ["shop", "admin"] });
export const out: string[] = [];
export const rich: (string | RichParts)[] = [];

out.push(i18n.t("title", { ns: "shop" }));
out.push(i18n.t("cart.title", { ns: "shop", count: 1 }));
out.push(i18n.t("dash", { ns: "admin", locale: "de", markers: false }));
rich.push(i18n.t("terms", { ns: "shop", link: (c) => c.join("") }));
out.push(i18n.ns("shop")("cart.title", { count: 2 }));
i18n.t("title"); // error: TS2345 no default namespace: pass { ns } to t()
i18n.t("cart.title", { count: 1 }); // error: TS2345 no default namespace: pass { ns } to t()
i18n.t("dash", { ns: "shop" }); // error: TS2345 "title" | "cart.title" | "terms"
i18n.t("cart.title", { ns: "shop" }); // error: TS2345 count
i18n.t("title", { ns: "nope" }); // error: TS2322 "nope"
i18n.t<"title", "shop">("title"); // error: TS2554 Expected 2 arguments
declare const loose: { ns?: "shop" };
i18n.t("title", loose); // error: TS2345 Types of property 'ns' are incompatible
const f: (key: string) => string = i18n.t; // error: TS2322 not assignable
// @ts-expect-error a rich key is not a plain string
export const notText: string = i18n.t("terms", { ns: "shop", link: (c) => c.join("") });
export { f };
