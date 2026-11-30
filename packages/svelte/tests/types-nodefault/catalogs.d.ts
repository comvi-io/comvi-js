// A project whose generated catalogs declare no `default` namespace (augmenting @comvi/svelte).
import type { Tag } from "@comvi/svelte";
declare module "@comvi/svelte" {
  interface Catalogs {
    shop: { title: never; "cart.title": { count: number }; terms: { link: Tag } };
    admin: { dash: never };
  }
}
