/**
 * What an app may already have where the module adds a page: a catch-all page that rejects an
 * unknown path, a file of its own in `public/`, a language that is not launched, a redirect of an
 * old URL under the default locale's prefix.
 */
export default defineNuxtConfig({
  srcDir: "app/",
  nitro: { prerender: { routes: ["/en/old"] } },
});
