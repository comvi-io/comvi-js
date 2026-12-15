import { defineSitemapEventHandler } from "#sitemap/server";
import { getRequestHost } from "h3";
import { posts } from "../../../cms";

// Every page once, as a URL in any one locale it has: the static pages, then the posts of the CMS.
const pages = () =>
  ["/", "/about", "/pricing", ...posts.map((post) => `/blog/${post.en}`)].map(
    (path) => new URL(path, "https://example.com"),
  );

/** The `<link rel="alternate" hreflang>` tags `useLocaleHead()` renders into a page. */
function alternatesOf(html: string) {
  return (html.match(/<link [^>]*rel="alternate"[^>]*>/g) ?? []).flatMap((link) => {
    const hreflang = /hreflang="([^"]+)"/.exec(link)?.[1];
    const href = /href="([^"]+)"/.exec(link)?.[1]?.replaceAll("&amp;", "&");
    return hreflang && href ? [{ hreflang, href }] : [];
  });
}

export default defineSitemapEventHandler(async (event) => {
  // The host this sitemap is served on: it lists that host's URLs only.
  const host = getRequestHost(event);
  const urls = new Map<
    string,
    { loc: string; alternatives: { hreflang: string; href: string }[] }
  >();
  for (const url of pages()) {
    // The page rendered on its own domain, without a cookie or a language.
    const html = await $fetch<string>(url.pathname, {
      headers: { host: url.host },
      responseType: "text",
    });
    const alternatives = alternatesOf(html);
    for (const { hreflang, href } of alternatives)
      if (hreflang !== "x-default" && new URL(href).host === host)
        urls.set(href, { loc: href, alternatives });
  }
  return [...urls.values()];
});
