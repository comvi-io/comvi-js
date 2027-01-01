/**
 * What the route middleware answers on a server and no file answers on a static site
 * (`nuxt generate`, a static preset), added while Nitro prerenders:
 *
 * - `/` under `always` and the old address of a translated page (`/de/pricing` of `/de/preise`)
 *   are requested too, so the middleware's redirect is written as a refresh page;
 * - the root page gets one inline script, which chooses the visitor's language as the server does
 *   for `/`.
 *
 * An app without server rendering (`ssr: false`) has one empty page for every URL, on a server too:
 * there the script is part of that page and acts on the root path only (`shellScript`).
 *
 * Nothing here is part of the app: a server build with `ssr` and the browser's bundle do not
 * change.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { functionSource } from "./locale-options";
import {
  canonicalOf,
  compareRank,
  compilePathnames,
  enabledIn,
  finishUrl,
  hasPrefixes,
  incomingOp,
  intersects,
  parseTemplate,
  pathOf,
  prefixOf,
  prefixUse,
  rankOf,
  recordsLocale,
  resolveAcceptLanguage,
  resolvePath,
  serializeLocaleCookie,
  splitLocalePrefix,
  type NormalizedRoutingOptions,
  type PathnamesMap,
  type RoutingShape,
  type Template,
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
  skip?: boolean;
}

/** The slice of Nitro this module uses (`nitropack` is Nuxt's dependency). */
export interface StaticNitro {
  options: {
    static?: boolean;
    baseURL?: string;
    output: { publicDir: string };
    /** `public/` of the app and its layers, and what modules add. */
    publicAssets?: { dir: string; baseURL?: string }[];
  };
  hooks: {
    hook(name: "prerender:routes", fn: (routes: Set<string>) => void): unknown;
    hook(name: "prerender:generate", fn: (route: Prerendered) => void): unknown;
    hook(name: "prerender:route", fn: (route: Prerendered) => void): unknown;
    hook(name: "prerender:done", fn: (r: { prerenderedRoutes: Prerendered[] }) => void): unknown;
  };
}

/** `/de/` and `/de` are one page. */
const bare = (path: string) => (path.length > 1 ? path.replace(/\/$/, "") : path);
/** Nitro keeps its routes decoded, and a crawled link with `app.baseURL`; `undefined`: no page. */
const pathOfRoute = (
  { route, fileName, error, skip }: Prerendered,
  base: string,
): string | undefined => {
  if (error || skip || !fileName?.endsWith(".html") || route.endsWith(".html")) return undefined;
  // `decodeURI` keeps the escapes of a URL's delimiters (`%2F`), which are not escaped twice.
  const path = encodeURI(route).replace(/%25(?=2[346BCF]|3[ABDF]|40)/gi, "%");
  return base && (path === base || path.startsWith(`${base}/`))
    ? path.slice(base.length) || "/"
    : path;
};

export function staticSite(nitro: StaticNitro, options: StaticSiteOptions): void {
  if (!nitro.options.static) return;
  const { routing } = options;
  const base = (nitro.options.baseURL ?? "/").replace(/\/+$/, "");

  // The prerenderer reads this set while it runs (its crawler adds the links it finds).
  // A route leaves it when its request begins, so the ones asked for are kept here.
  let add: ((route: string) => unknown) | undefined;
  const asked = new Set<string>();
  const added = new Set<string>();
  nitro.hooks.hook("prerender:routes", (routes) => {
    for (const route of routes) asked.add(bare(route));
    add = routes.add.bind(routes);
    routes.add = (route) => {
      asked.add(bare(route));
      return add!(route) as typeof routes;
    };
  });
  const { publicDir } = nitro.options.output;
  // A file of the app's own `public/` answers its address on a server too. Nitro copies them
  // after the prerender, and never over a page.
  const isPublic = (path: string) =>
    (nitro.options.publicAssets ?? []).some(({ dir, baseURL = "/" }) => {
      const at = baseURL.replace(/\/*$/, "/");
      const file = join(dir, path.slice(at.length)).replace(/[\\/]$/, "");
      return (
        path.startsWith(at) &&
        (existsSync(join(file, "index.html")) ||
          existsSync(`${file}.html`) ||
          !!statSync(file, { throwIfNoEntry: false })?.isFile())
      );
    });
  nitro.hooks.hook("prerender:route", (route) => {
    const path = pathOfRoute(route, base);
    const more = path && redirectsTo(path, options);
    if (!more || !add) return;
    const name = decodeURI(more);
    if ([more, name].some((known) => asked.has(bare(known)) || added.has(bare(known)))) return;
    if (isPublic(name)) return;
    added.add(bare(name));
    add(more);
  });
  // The app may answer such a route itself (a catch-all page, a middleware, a rule), as on a
  // server. An address it refuses (a 404) is no page, as before, and does not fail the build; a
  // server error does.
  nitro.hooks.hook("prerender:generate", (route) => {
    const at = bare(route.route);
    if (!route.error || !added.has(at) || asked.has(at)) return;
    if (!((route.error as { statusCode?: number }).statusCode! < 500)) return;
    route.skip = true;
    delete route.error;
  });

  nitro.hooks.hook("prerender:done", ({ prerenderedRoutes }) => {
    const files = new Map<string, string>();
    for (const route of prerenderedRoutes) {
      const path = pathOfRoute(route, base);
      if (path) files.set(bare(path), join(publicDir, route.fileName!));
    }
    const root = files.get("/");
    // Under `never` every locale's root is `/`.
    if (!root || !hasPrefixes(routing.localePrefix)) return;
    // The languages a visitor can be sent to: those whose own root is a page, not a redirect
    // (of the app, perhaps back to `/`).
    const homes = routing.locales.flatMap((locale) => {
      const url = finishUrl(routing, "/", locale);
      if (url === "/") return [[locale, ""] as const];
      const file = files.get(bare(url));
      return file && refreshOf(readFileSync(file, "utf8")) === undefined
        ? [[locale, base + url] as const]
        : [];
    });
    const html = readFileSync(root, "utf8");
    const target = refreshOf(html);
    const own = homes.find(([locale]) => locale === routing.defaultLocale)?.[1];
    // The root is the default locale's page, or the module's redirect to it: a redirect of the
    // app (`routeRules`, a middleware) is answered before any detection on a server too.
    if (own === undefined || homes.length < 2 || (own ? target !== own : target !== undefined))
      return;
    // A host may answer any address with this file (a fallback for paths it has no file for).
    const at = new URL(`http://x${base}`).pathname.replace(/\/$/, "");
    const offered = Object.fromEntries(homes);
    const script = visitScript(
      routing,
      offered,
      `if(location.pathname.replace(/\\/$/,"")!==${inline(at)})return;`,
      undefined,
      routing.locales.filter((locale) => !(locale in offered)),
    );
    if (!script) return;
    writeFileSync(root, inHead(html, script));

    // A switch link to the default locale (`/en/about`) opened as a document, in a new tab or
    // before the app has started, is a refresh page to `/about`. It records the choice, as the
    // server's redirect does: `/` would send the visitor back otherwise. The stored choice of a
    // locale that does not have the page stays, as there (`recordsLocale`).
    const { localeCookie, defaultLocale } = routing;
    if (!localeCookie || prefixUse(routing.localePrefix, true) !== 0) return;
    const cookie = serializeLocaleCookie(localeCookie, defaultLocale, localeCookie.secure);
    const map = options.pathnames();
    const compiled = map && compilePathnames(map, true);
    for (const [path, file] of files) {
      const { locale, rest } = splitLocalePrefix(path, routing.locales, routing.localePrefixes);
      if (locale !== defaultLocale) continue;
      const page = compiled && resolvePath(compiled, rest, locale, options.unprefixed);
      const own = (compiled && page && page.t === 0 && pathOf(compiled, page, locale)) || rest;
      const html = readFileSync(file, "utf8");
      // The module's redirect to the page's own URL, not another one of the app.
      if (bare(refreshOf(html) ?? "") !== bare(base + finishUrl(routing, own, locale))) continue;
      const without = routing.locales.filter(
        (stored) => page && !recordsLocale(compiled, routing, page, locale, stored),
      );
      const unless = without.length
        ? `if(!${inline(without)}.some(${storedSource(localeCookie.name)}))`
        : "";
      writeFileSync(file, inHead(html, `${unless}document.cookie=${inline(cookie)}`));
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
  return finishUrl(routing, old, locale, { op: incomingOp(routing, named, locale) });
}

/** The target of a refresh page (`sendRedirect` of h3, Nuxt's `navigateTo`), else `undefined`. */
const refreshOf = (html: string): string | undefined =>
  /^<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=([^"]*)">/i.exec(
    html,
  )?.[1];

/** The source of a function: is this locale the one in the cookie? */
const storedSource = (name: string) =>
  `c=>\`; \${document.cookie}; \`.includes(${inline(`; ${name}=`)}+encodeURIComponent(c)+"; ")`;

/** The source of a statement: the cookie now names the locale the expression `of` gives. */
const writes = (cookie: Exclude<StaticRouting["localeCookie"], false>, of: string) => {
  // `<name>=x; Path=/; …` without the name and the value
  const attributes = serializeLocaleCookie(cookie, "x", cookie.secure).slice(
    cookie.name.length + 2,
  );
  return `document.cookie=${inline(`${cookie.name}=`)}+encodeURIComponent(${of})+${inline(attributes)};`;
};

/**
 * For a script that reads a path under the default locale's prefix: the pages some locale does not
 * have (`recordsLocale`), each with the fixed segments of its path (`0`: a parameter), its tail
 * (`Tail`) and those locales, or `0` for a page the default locale does not have, a 404. The first
 * match is the page, in the order `resolvePath` comes to: the locale's own paths (without
 * parameters first, then by rank), a key it does not use before the patterns that are their own
 * key and rank lower (the path is that key's page), and last a path only one page has in another
 * language. So a page every locale has is listed too where a later pattern would match it. Not
 * seen: a page with parameters whose URL in the other locale is another page's.
 */
function pagesWithout(
  { locales, defaultLocale }: StaticRouting,
  map: PathnamesMap | undefined,
): [path: (string | 0)[], tail: number, without: string[] | 0][] {
  const compiled = compilePathnames(map, true);
  if (!compiled) return [];
  const literal = (t: Template) => !t.t && t.f.every((part) => typeof part === "string");
  const own: Entry[] = [];
  const unused: Entry[] = [];
  const foreign = new Map<string, Entry | undefined>();
  for (const [key, byLocale] of Object.entries(map!)) {
    const here = byLocale && byLocale[defaultLocale];
    const without =
      byLocale === false || here === false
        ? (0 as const)
        : locales.filter((locale) => !enabledIn(compiled, key, locale));
    const entry = (path: string): Entry => {
      const t = parseTemplate(path, true) as Template;
      return { t, without, keyed: path === key, literal: literal(t), rank: rankOf(t) };
    };
    // (a page outside i18n is its key in every locale)
    if (byLocale === false || here !== false) own.push(entry(here || key));
    if (byLocale && (here === false || (here && here !== key))) unused.push(entry(key));
    for (const path of new Set(Object.values(byLocale || {}))) {
      const other = path && entry(path);
      if (!other || !other.literal) continue;
      const at = other.t.f.join("/");
      foreign.set(at, foreign.has(at) ? undefined : other);
    }
  }
  const order = (a: Entry, b: Entry) => +b.literal - +a.literal || compareRank(a.rank, b.rank);
  own.sort(order);
  for (const entry of unused.sort(order)) {
    const at = own.findIndex(
      (other) =>
        !other.literal && other.keyed && order(entry, other) < 0 && intersects(entry.t, other.t),
    );
    // A path without parameters is one page's: the first that matches it.
    const taken = entry.literal && own.slice(0, at).some((other) => intersects(entry.t, other.t));
    own.splice(at < 0 || taken ? own.length : at, 0, entry);
  }
  const lacks = ({ without }: Entry) => without === 0 || without.length > 0;
  return [...own, ...foreign.values()]
    .filter((entry) => entry !== undefined)
    .filter(
      (entry, i, all) =>
        lacks(entry) ||
        all.slice(i + 1).some((later) => lacks(later) && intersects(entry.t, later.t)),
    )
    .map(({ t, without }) => [
      t.f.map((part) => (typeof part === "string" ? part : 0)),
      t.t,
      without,
    ]);
}
/**
 * The source of an expression: the entry of `list` (`pagesWithout`) the path `of` is. The path is
 * read as the engine compares it; one with a malformed escape is no page of the map.
 */
const pageIn = (list: string, of: string) =>
  `((X,p)=>{try{const R=p.split("/").filter(Boolean).map(s=>encodeURIComponent(decodeURIComponent(s))),n=R.length;` +
  `return n?X.find(([f,t])=>n>=f.length&&(t>1||n<=f.length+t)&&f.every((s,i)=>!s||s===R[i])):0}catch{}})(${list},${of})`;

/** A path of a page in `pagesWithout`. */
interface Entry {
  t: Template;
  without: string[] | 0;
  /** the path is the page's key */
  keyed: boolean;
  literal: boolean;
  rank: number[];
}

/** A value or an expression inside an inline script: it cannot close the element. */
const safe = (source: string) => source.replace(/<(?=\/script|!--)/gi, "\\x3C");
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
 * The script of an app with `ssr: false`, in the one empty page it has for every URL. It runs
 * before the app starts and gives the root path the URL of the visitor's locale, which the app
 * then opens: no request, and nothing was drawn.
 *
 * - `as-needed`: `/en/about`, a switch link to the default locale, records the choice, as the
 *   server's redirect does (not over the choice of a locale that does not have the page).
 * - `never`: the URL names no locale, so the script writes the cookie the app reads, on any path,
 *   as a server chooses there. A switch link (`/de/about`) names one, which it records. With `pathnames` a path can name one (`/preise`), which a server
 *   asks first: then only the root path chooses.
 */
export function shellScript(
  routing: StaticRouting,
  pathnames: PathnamesMap | undefined,
): string | undefined {
  const { localePrefix, localeCookie, localeDetection, locales, defaultLocale } = routing;
  const prefixes = hasPrefixes(localePrefix);
  // Without prefixes the cookie is all the app can read.
  if (!prefixes && !(localeCookie && localeDetection && localeDetection.order.includes("cookie")))
    return undefined;
  const homes = locales.map((locale) => {
    const url = finishUrl(routing, "/", locale);
    return [locale, url === "/" ? "" : url];
  });
  let choice = "";
  if (localeCookie && prefixes && prefixUse(localePrefix, true) === 0) {
    const head = `/${prefixOf(defaultLocale, routing.localePrefixes)}`.toLowerCase();
    const without = pagesWithout(routing, pathnames);
    const find = `const m=${pageIn(inline(without), `W.slice(P.length+${head.length})`)};if(!m||m[2]&&!m[2].some(stored))`;
    choice = `if((W+"/").toLowerCase().startsWith(P.toLowerCase()+${inline(`${head}/`)})){${without.length ? find : ""}document.cookie=${inline(serializeLocaleCookie(localeCookie, defaultLocale, localeCookie.secure))}}`;
  }
  if (localeCookie && !prefixes) {
    // Only a page outside i18n has no URL here (a 404), and no locale lacks a page.
    const pages = locales.map((locale) =>
      inline(pagesWithout({ ...routing, defaultLocale: locale }, pathnames)),
    );
    const lists = [...new Set(pages)];
    const heads = locales.map((locale, i) => [
      prefixOf(locale, routing.localePrefixes).toLowerCase(),
      locale,
      lists.indexOf(pages[i]!),
    ]);
    const found = pathnames
      ? pageIn(`[${lists.join()}][N[2]]`, "W.slice(P.length+1+N[0].length)")
      : "";
    choice =
      `const N=${inline(heads)}.find(([p])=>p===(W.slice(P.length).split("/")[1]||"").toLowerCase());` +
      `if(N){${found && `const m=${found};if(!m||m[2])`}if(!stored(N[1]))${writes(localeCookie, "N[1]")}return}`;
  }
  // `app.baseURL` as the running server has it: Nuxt's own script, just before this one.
  const base = `const B=((window.__NUXT__||{}).config||{app:{}}).app.baseURL||"/",P=B.replace(/\\/+$/,"");`;
  return visitScript(
    routing,
    Object.fromEntries(homes),
    `${base}const W=location.pathname.replace(/\\/$/,"");${choice}` +
      (prefixes || pathnames ? "if(W!==P)return;" : ""),
    `history.replaceState(history.state,"",P+U[l]+location.search+location.hash)`,
  );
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
  start = "",
  go = `location.replace(U[l]+location.search+location.hash);document.write("<plaintext hidden>")`,
  /** the locales with no root to offer: a stored choice of one stays, and the visitor here */
  closed: readonly string[] = [],
): string | undefined {
  if (!localeDetection) return undefined;
  const { order, queryParam, resolveAcceptLanguage: custom } = localeDetection;
  const sources = order.flatMap((source) => {
    if (source === "query" && queryParam)
      return [`l=l||ok(new URLSearchParams(location.search).get(${inline(queryParam)}))`];
    if (source === "cookie" && localeCookie)
      return [
        `l=l||L.find(stored)${closed.length ? `;if(!l&&${inline(closed)}.some(stored))return` : ""}`,
      ];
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
  return [
    "(()=>{",
    // (not the phones named CUBOT)
    `if(/(^|[^u]|[^c]u)bot|crawl|spider|slurp|google-|googleother/i.test(navigator.userAgent))return;`,
    localeCookie ? `const stored=${storedSource(name)};` : "",
    start,
    `const U=${inline(homes)},D=${inline(defaultLocale)},L=Object.keys(U),ok=c=>L.includes(c)?c:"";let l="",a;`,
    `${sources.join(";")};l=l||D;`,
    localeCookie ? `if(!stored(l))${writes(localeCookie, "l")}` : "",
    `if(U[l]){${go}}`,
    "})()",
  ].join("");
}
