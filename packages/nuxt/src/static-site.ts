/**
 * What the route middleware answers on a server and no file answers on a static site
 * (`nuxt generate`, a static preset), added while Nitro prerenders:
 *
 * - `/` under `always` and the old address of a translated page (`/de/pricing` of `/de/preise`)
 *   are requested too, so the middleware's redirect is written as a refresh page;
 * - the root page gets one inline script, which chooses the visitor's language as the server does
 *   for `/`.
 *
 * Nothing here is part of the app: a server build and the browser's bundle do not change.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { functionSource } from "./locale-options";
import {
  canonicalOf,
  compilePathnames,
  finishUrl,
  hasPrefixes,
  pathOf,
  prefixUse,
  resolveAcceptLanguage,
  resolvePath,
  serializeLocaleCookie,
  splitLocalePrefix,
  type NormalizedRoutingOptions,
  type PathnamesMap,
  type RoutingShape,
} from "./runtime/_vendor/locale-routing";

export type StaticRouting = Omit<RoutingShape, "locales"> &
  Pick<NormalizedRoutingOptions, "locales" | "localeCookie" | "localeDetection">;

export interface StaticSiteOptions {
  routing: StaticRouting;
  /** The locales that share the unprefixed route table. */
  unprefixed: readonly string[];
  /** The effective map, known once the pages are. */
  pathnames: () => PathnamesMap | undefined;
}

/** A route Nitro prerendered. */
interface Prerendered {
  route: string;
  fileName?: string;
  error?: unknown;
}

/** The slice of Nitro this module uses (`nitropack` is Nuxt's dependency). */
export interface StaticNitro {
  options: { static?: boolean; baseURL?: string; output: { publicDir: string } };
  hooks: {
    hook(name: "prerender:routes", fn: (routes: Set<string>) => void): unknown;
    hook(name: "prerender:route", fn: (route: Prerendered) => void): unknown;
    hook(name: "prerender:done", fn: (r: { prerenderedRoutes: Prerendered[] }) => void): unknown;
  };
}

/** `/de/` and `/de` are one page. */
const bare = (path: string) => (path.length > 1 ? path.replace(/\/$/, "") : path);
/** Nitro keeps its routes decoded, and a crawled link with `app.baseURL`; `undefined`: no page. */
const pathOfRoute = ({ route, fileName, error }: Prerendered, base: string): string | undefined => {
  if (error || !fileName?.endsWith(".html") || route.endsWith(".html")) return undefined;
  const path = encodeURI(route).replace(/%25/g, "%");
  return base && (path === base || path.startsWith(`${base}/`))
    ? path.slice(base.length) || "/"
    : path;
};

export function staticSite(nitro: StaticNitro, options: StaticSiteOptions): void {
  if (!nitro.options.static) return;
  const { routing } = options;
  const base = (nitro.options.baseURL ?? "/").replace(/\/+$/, "");

  // The prerenderer reads this set while it runs (its crawler adds the links it finds).
  let routes: Set<string> | undefined;
  nitro.hooks.hook("prerender:routes", (set) => void (routes = set));
  nitro.hooks.hook("prerender:route", (route) => {
    const path = pathOfRoute(route, base);
    const more = path && redirectsTo(path, options);
    if (more) routes?.add(more);
  });

  nitro.hooks.hook("prerender:done", ({ prerenderedRoutes }) => {
    const files = new Map<string, string>();
    for (const route of prerenderedRoutes) {
      const path = pathOfRoute(route, base);
      if (path) files.set(bare(path), join(nitro.options.output.publicDir, route.fileName!));
    }
    const root = files.get("/");
    // Under `never` every locale's root is `/`.
    if (!root || !hasPrefixes(routing.localePrefix)) return;
    // The languages a visitor can be sent to: those whose own root page is a file.
    const homes = routing.locales.flatMap((locale) => {
      const url = finishUrl(routing, "/", locale);
      return files.has(bare(url)) ? [[locale, url === "/" ? "" : base + url] as const] : [];
    });
    const html = readFileSync(root, "utf8");
    const target = refreshOf(html);
    const own = homes.find(([locale]) => locale === routing.defaultLocale)?.[1];
    // The root is the default locale's page, or the module's redirect to it: a redirect of the
    // app (`routeRules`, a middleware) is answered before any detection on a server too.
    if (own === undefined || homes.length < 2 || (own ? target !== own : target !== undefined))
      return;
    const script = visitScript(routing, Object.fromEntries(homes));
    if (!script) return;
    writeFileSync(root, inHead(html, script));

    // A switch link to the default locale (`/en/about`) opened as a document, in a new tab or
    // before the app has started, is a refresh page to `/about`. It records the choice, as the
    // server's redirect does: `/` would send the visitor back otherwise.
    const { localeCookie, defaultLocale } = routing;
    if (!localeCookie || prefixUse(routing.localePrefix, true) !== 0) return;
    const cookie = serializeLocaleCookie(localeCookie, defaultLocale, localeCookie.secure);
    for (const [path, file] of files) {
      if (splitLocalePrefix(path, routing.locales, routing.localePrefixes).locale !== defaultLocale)
        continue;
      const page = readFileSync(file, "utf8");
      if (refreshOf(page) !== undefined)
        writeFileSync(file, inHead(page, `document.cookie=${inline(cookie)}`));
    }
  });
}

/**
 * The address the server redirects to the generated page `path`, which no link of the app leads
 * to: `/` for the default locale's root under `always`, and with `pathnames` the page's key path
 * where the locale has its own (`/de/pricing` for `/de/preise`).
 */
export function redirectsTo(
  path: string,
  { routing, unprefixed, pathnames }: StaticSiteOptions,
): string | undefined {
  const { locales, defaultLocale, localePrefix, localePrefixes } = routing;
  const { locale: named, rest } = splitLocalePrefix(path, locales, localePrefixes);
  const always = prefixUse(localePrefix, true) === 1;
  if (always && !named) return undefined;
  const locale = named ?? defaultLocale;
  if (rest === "/") return always && locale === defaultLocale ? "/" : undefined;
  const map = pathnames();
  const compiled = map && compilePathnames(map, true);
  if (!compiled) return undefined;
  const page = resolvePath(compiled, rest, locale, unprefixed);
  // The page's own URL in this locale (`via` 1), not another URL that redirects there.
  if (!page || page.t !== 0 || page.via !== 1) return undefined;
  const old = canonicalOf(compiled, page);
  if (old === bare(rest)) return undefined;
  // The key's path may be another page's URL here: then it is no old address.
  const again = resolvePath(compiled, old, locale, unprefixed);
  if (!again || again.t !== 0 || pathOf(compiled, again, locale) !== bare(rest)) return undefined;
  return finishUrl(routing, old, locale);
}

/** The target of a refresh page (`sendRedirect` of h3, Nuxt's `navigateTo`), else `undefined`. */
const refreshOf = (html: string): string | undefined =>
  /^<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=([^"]*)">/i.exec(
    html,
  )?.[1];

/** A value or an expression inside an inline script: it cannot close the element. */
const safe = (source: string) =>
  source.replace(/<(?=\/script)/gi, "<\\").replace(/<!--/g, "<\\!--");
const inline = (value: unknown) => safe(JSON.stringify(value));

/**
 * The script where it runs before anything is drawn: after the charset (which must stay within
 * the document's first 1024 bytes) and after a policy the page sets in a `<meta>`, which decides
 * about this script too.
 */
function inHead(html: string, script: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (!head) return html;
  let at = head.index + head[0].length;
  const rest = html.slice(at, html.search(/<\/head>|<body/i));
  for (const tag of [
    /<meta charset=[^>]*>/i,
    /<meta[^>]*http-equiv="?content-security-policy"?[^>]*>/i,
  ]) {
    const found = tag.exec(rest);
    if (found) at = Math.max(at, head.index + head[0].length + found.index + found[0].length);
  }
  return `${html.slice(0, at)}<script>${script}</script>${html.slice(at)}`;
}

/**
 * The server's selection for `/` (`selectLocale` on a path without a locale), in the browser: the
 * sources of `localeDetection.order` a page can read, then the default locale. `header` is not
 * one of them. `homes`: each locale's root URL, `""` for the page the script is in.
 *
 * It records the locale as the server's answer to `/` does. A crawler sends the server no
 * language and gets the default locale; in a browser it has one, so it is told by its name.
 *
 * Where it leaves, it also ends the document (`<plaintext>` turns the rest of it into hidden
 * text): nothing of the other language is drawn, no app starts, and the refresh of a redirect
 * page is not read.
 */
export function visitScript(
  { defaultLocale, localeCookie, localeDetection }: StaticRouting,
  homes: Record<string, string>,
): string | undefined {
  if (!localeDetection) return undefined;
  const { order, queryParam, resolveAcceptLanguage: custom } = localeDetection;
  const sources = order.flatMap((source) => {
    if (source === "query" && queryParam)
      return [`l=l||ok(new URLSearchParams(location.search).get(${inline(queryParam)}))`];
    if (source === "cookie" && localeCookie) return ["l=l||L.find(stored)"];
    // The header a browser sends for `navigator.languages`, read by the server's own matcher;
    // an answer outside `locales` ends the detection, as there.
    if (source === "accept-language")
      return [
        `if(!l&&(a=(navigator.languages||[]).map((t,i)=>i?t+";q="+Math.max(1-i/10,.1).toFixed(1):t).join())&&(a=(${safe(functionSource(custom ?? resolveAcceptLanguage))})(a,L,D)))l=ok(a)||D`,
      ];
    return [];
  });
  if (!sources.length) return undefined;
  const name = localeCookie ? localeCookie.name : "";
  // `<name>=x; Path=/; …` without the name and the value
  const attributes =
    localeCookie &&
    serializeLocaleCookie(localeCookie, "x", localeCookie.secure).slice(name.length + 2);
  return [
    "(()=>{",
    `if(/bot|crawl|spider|slurp|google-|googleother/i.test(navigator.userAgent))return;`,
    `const U=${inline(homes)},D=${inline(defaultLocale)},L=Object.keys(U),ok=c=>L.includes(c)?c:"";let l="",a;`,
    localeCookie
      ? `const stored=c=>\`; \${document.cookie}; \`.includes(${inline(`; ${name}=`)}+encodeURIComponent(c)+"; ");`
      : "",
    `${sources.join(";")};l=l||D;`,
    attributes
      ? `if(!stored(l))document.cookie=${inline(`${name}=`)}+encodeURIComponent(l)+${inline(attributes)};`
      : "",
    `if(U[l]){location.replace(U[l]+location.search+location.hash);document.write("<plaintext hidden>")}`,
    "})()",
  ].join("");
}
