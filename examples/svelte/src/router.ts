import { createRouter } from "sv-router";
import Start from "./pages/Start.svelte";
import Features from "./pages/Features.svelte";
import Account from "./pages/Account.svelte";

// The app's three pages, at real paths (`/about`, never `#/about`). `<Router />` in App.svelte
// renders the current one, and a click on a same-origin `<a href>` navigates in place; `p()`
// builds those hrefs and rejects a path that is not a route. Any other path shows the start page.
export const { p, route } = createRouter({
  "/": Start,
  "/features": Features,
  "/about": Account,
  "*": Start,
});
