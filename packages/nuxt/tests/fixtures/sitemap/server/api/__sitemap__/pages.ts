import { defineSitemapEventHandler } from "#sitemap/server";
import { getRequestHeader } from "h3";

// The stand builds this one file in every mode: the values of the docs page's recipe, by mode.
const mode = process.env.COMVI_FIXTURE_MODE;

// Your `comvi.locales`, as codes: a locale written `{ code: "en", … }` is "en".
const LOCALES = ["en", "de", "fr"];
// The default locale's home: "https://example.com" under `localePrefix: "as-needed"`,
// "https://example.com/en" under "always".
const HOME = mode === "always" ? "https://example.com/en" : "https://example.com";
// With `comvi.domains`, every domain's host; without, [].
// The stand writes one in capitals, as a config might.
const DOMAINS = (mode === "domains" ? ["example.com", "Example.DE"] : []).map(normalize);

/** A host as `@comvi/nuxt` compares it: trimmed and lowercased, its port kept. */
function normalize(host: string) {
  return host.trim().toLowerCase();
}

/** Every page once, by its URL in any one locale it has. Throws when the CMS fails. */
async function pages(): Promise<string[]> {
  const posts = await $fetch<{ slug: string }[]>("/api/cms/posts");
  return [
    HOME,
    // The stand: a seed in German on its own domain renders there.
    mode === "domains" ? "https://example.de/ueber-uns" : `${HOME}/about`,
    `${HOME}/pricing`,
    // The stand: an old URL that redirects.
    `${HOME}/old`,
    ...posts.map((post) => `${HOME}/blog/${encodeURIComponent(post.slug)}`),
  ];
}

/** An attribute value as Vue writes it, its entities decoded. */
const decode = (value: string) =>
  value.replace(
    /&(amp|quot|#39|lt|gt);/g,
    (_, name: string) =>
      ({ amp: "&", quot: '"', "#39": "'", lt: "<", gt: ">" })[name as "amp"] ?? "",
  );

/** The `<link rel="alternate" hreflang href>` tags in the page's `<head>`, checked. */
function alternatesOf(html: string) {
  const head = /<head[^>]*>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? "";
  return (head.match(/<link\b[^>]*>/g) ?? []).flatMap((link) => {
    const attr = (name: string) => {
      const value = new RegExp(`\\s${name}="([^"]*)"`).exec(link)?.[1];
      return value === undefined ? undefined : decode(value);
    };
    const hreflang = attr("hreflang");
    const href = URL.canParse(attr("href") ?? "") ? new URL(attr("href")!) : undefined;
    if (attr("rel") !== "alternate" || !hreflang || !href) return [];
    if (hreflang !== "x-default" && !LOCALES.includes(hreflang)) return [];
    if (href.protocol !== "https:" && href.protocol !== "http:") return [];
    return [{ hreflang, href: href.href }];
  });
}

/** The page as a crawler gets it, on its own host; `undefined`, with a warning, for any other answer. */
async function render(url: URL): Promise<string | undefined> {
  const response = await $fetch.raw<string>(url.pathname + url.search, {
    headers: { host: url.host },
    responseType: "text",
    redirect: "manual",
    ignoreResponseError: true,
  });
  const html = response._data ?? "";
  const refresh = /<meta[^>]*http-equiv="refresh"/i.test(html);
  if (response.status === 200 && !refresh) return html;
  console.warn(
    `[sitemap] ${url.href} answered ${response.status === 200 ? "with a refresh" : response.status}: left out`,
  );
}

/** One entry per URL of every page, on `host` (with domains) or everywhere; cached per host. */
const entries = defineCachedFunction(
  async (host: string) => {
    const urls = new Map<
      string,
      { loc: string; alternatives: { hreflang: string; href: string }[] }
    >();
    for (const seed of await pages()) {
      const html = await render(new URL(seed));
      if (html === undefined) continue;
      const alternatives = alternatesOf(html);
      for (const { hreflang, href } of alternatives)
        if (hreflang !== "x-default" && (!DOMAINS.length || new URL(href).host === host))
          urls.set(href, { loc: href, alternatives });
    }
    return [...urls.values()];
  },
  { name: "sitemap-pages", maxAge: 600, getKey: (host: string) => host || "all" },
);

export default defineSitemapEventHandler(async (event) => {
  // Nuxt Sitemap passes the sitemap request's X-Forwarded-Host, else its Host, as `host`.
  const host = normalize(getRequestHeader(event, "host") ?? "");
  if (DOMAINS.length && !DOMAINS.includes(host)) return [];
  return entries(DOMAINS.length ? host : "");
});
