import { defineSitemapEventHandler } from "#sitemap/server";
import { posts } from "../../../cms";

// Every page once, in any one locale it has: the static pages, then the posts of the CMS.
const pages = () => ["/", "/about", "/pricing", ...posts.map((post) => `/blog/${post.en}`)];

/** The `<link rel="alternate" hreflang>` tags `useLocaleHead()` renders into a page. */
function alternatesOf(html: string) {
  return (html.match(/<link [^>]*rel="alternate"[^>]*>/g) ?? []).flatMap((link) => {
    const hreflang = /hreflang="([^"]+)"/.exec(link)?.[1];
    const href = /href="([^"]+)"/.exec(link)?.[1]?.replaceAll("&amp;", "&");
    return hreflang && href ? [{ hreflang, href }] : [];
  });
}

export default defineSitemapEventHandler(async () => {
  const urls = new Map<
    string,
    { loc: string; alternatives: { hreflang: string; href: string }[] }
  >();
  for (const path of pages()) {
    // The page as a crawler gets it: rendered by this server, without a cookie or a language.
    const alternatives = alternatesOf(await $fetch<string>(path, { responseType: "text" }));
    // One entry per locale of the page, each with the same alternates.
    for (const { hreflang, href } of alternatives)
      if (hreflang !== "x-default") urls.set(href, { loc: href, alternatives });
  }
  return [...urls.values()];
});
