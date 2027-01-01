/**
 * Build time: the route table of `comvi.pathnames` and the route name
 * table the runtime reads. Never imported by the runtime.
 *
 * - Input is the SOURCE records only: the records it generates are remembered (a WeakSet,
 *   unforgeable by a page's own meta), and a pass that receives them drops them and starts
 *   from the previous source set plus the records it has not seen, children of a generated
 *   parent included (an `extendPages` rerun is idempotent; the probes saw a fresh scan on every
 *   rerun on Nuxt 3.7.0 and 4.6.2, so this is a guard).
 * - Each record's FULL source template is resolved through its parent chain; a record whose
 *   template is a key of the map (or a page the module lists) is cloned at the absolute
 *   path of its record in the locale, every other record at the absolute source path. Deeper
 *   paths inherit nothing.
 * - Map records carry `meta.comvi.key`; the module's router options mark those records
 *   case-sensitive (aliases included): Nuxt does not hand a page's own `sensitive` to vue-router.
 */
import { readFileSync } from "node:fs";
import type { NuxtPage } from "@nuxt/schema";
import {
  encodePath,
  encodeSegment,
  formatUrl,
  pathOf,
  resolvePath,
  compilePathnames,
  intersects,
  localeFreeSegment,
  catchAllPattern,
  checkStaticBuild,
  parseTemplate,
  hasPrefixes,
  domainsUnprefixed,
  prefixOf,
  prefixUse,
  splitLocalePrefix,
  unprefixedLocales,
  validatePathnames,
  type DomainConfig,
  type LocalePrefixMode,
  type LocalePrefixes,
  type PathnamesMap,
  type Template,
} from "./runtime/_vendor/locale-routing";
import { parseRouteName, routeNameOf } from "./runtime/routing/names";
import { isExternalTarget } from "./runtime/utils/locale-path";

export { parseRouteName };

/** The module's own build errors: one table of codes. */
export const NUXT_ROUTE_ERRORS = {
  missing_page: "names no page of the app",
  name_suffix: "ends in a locale suffix the module reserves for its own routes",
  duplicate_name: "has the same route name as another page",
  alias_overlap: "is an alias that matches the URLs of `comvi.pathnames`",
  alias_locale: "is an alias that starts with a locale code",
  listed_page: "is outside `comvi.pathnames` and overlaps the map, so the module lists it",
  unsupported_page: "has a path the module cannot read as a template, beside `comvi.pathnames`",
  root_optional: "is a root optional segment beside `comvi.pathnames`",
  page_meta: "sets a route field in `definePageMeta`, which this Nuxt applies after the module",
  early404: "cannot be used with `comvi.pathnames`",
  trust_without_domains: "has no effect without `comvi.domains`",
  prefix_page:
    "is the first segment of a page's path, so the page's URLs would be read as that locale's prefix",
  prefix_reserved: "is a path the route middleware leaves alone (`/api`, `/_nuxt`)",
  false_nested:
    "takes part of a nested section out of i18n, or a locale out of a page with child pages",
  layer_merge:
    "is set in more than one layer, and Nuxt would merge the values into one neither layer wrote",
  no_locales: "is missing or empty",
  no_default_locale: "is missing",
  locale_page: "has a parameter named `locale`, which the module reserves",
  slash_strict:
    "ends every URL with a slash, and `router.options.strict` matches no such URL to a page whose path has none",
  domain_shared_render:
    "renders a route of a page once for every host, so one domain's answer would be served on every domain of `comvi.domains`",
} as const;
export type NuxtRouteErrorCode = keyof typeof NUXT_ROUTE_ERRORS;

/** An `Error` with the code, as `routingError` builds them. */
export function routeError(code: NuxtRouteErrorCode, where: string, fix: string): Error {
  const error = new Error(`[@comvi/nuxt] ${where} ${NUXT_ROUTE_ERRORS[code]}${fix}`) as Error & {
    code: NuxtRouteErrorCode;
  };
  error.code = code;
  return error;
}

/**
 * The core's grammar check of the map, its errors in the module's one form (`comvi.pathnames[…]`,
 * as every other option of the module is named).
 */
export function checkPathnames(...args: Parameters<typeof validatePathnames>): void {
  try {
    validatePathnames(...args);
  } catch (error) {
    if (error instanceof Error)
      error.message = error.message.replace(/`pathnames(?=[`[])/g, "`comvi.pathnames");
    throw error;
  }
}

/** The route name table: `[route name, [source name, key ("" off the map), locale]]`. */
export interface RouteTables {
  names: [string, [string, string, string]][];
}

export interface RouteOptions {
  pathnames: PathnamesMap;
  locales: readonly string[];
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  /** Custom prefixes: a clone's path carries the locale's prefix; its name keeps the code. */
  localePrefixes?: LocalePrefixes;
  /** Domains: the table does not depend on the host. */
  domains?: readonly DomainConfig[];
}

/**
 * The first segments that name a locale (its custom prefix, else its code): no unprefixed
 * record's first parameter matches one (the core's `localeFreeSegment`).
 */
export const prefixHeads = (o: Pick<RouteOptions, "locales" | "localePrefixes">): string[] =>
  o.locales.map((l) => prefixOf(l, o.localePrefixes));

/**
 * A vue-router path as a `pathnames` template, or `undefined` when it is not one (a custom
 * regex, a parameter inside a segment): `:x()` → `[x]`, `:x?` → `[[x]]`, `:x(.*)*` →
 * `[...x]`, a literal decoded.
 */
export function toTemplate(path: string): string | undefined {
  if (path === "/") return "/";
  const out: string[] = [];
  for (const s of path.split("/").slice(1)) {
    const m = /^:(\w+)(\(\)|\?|\(\.\*\)\*)?$/.exec(s);
    if (m) out.push(m[2] === "?" ? `[[${m[1]}]]` : m[2] === "(.*)*" ? `[...${m[1]}]` : `[${m[1]}]`);
    else if (!s || /[:()*?+[\]\\]/.test(s)) return undefined;
    else {
      try {
        out.push(decodeURIComponent(s));
      } catch {
        return undefined;
      }
    }
  }
  return "/" + out.join("/");
}

/**
 * THE one translation of a `pathnames` template into vue-router syntax: `[x]` → `:x()`, `[[x]]` → `:x?`, `[...x]` → `:x(.*)*`; a
 * catch-all at the root matches one or more non-empty segments; a parameter that is the first
 * segment of an UNPREFIXED record never matches a locale code (`heads`, each locale's
 * prefix, {@link prefixHeads}); literals in the core's encoded form, or `readable` as written.
 */
export function keyToRoutePath(
  template: string,
  unprefixed: boolean,
  heads: readonly string[],
  readable: boolean,
): string {
  return template
    .split("/")
    .map((s, i) => {
      if (!s.startsWith("[")) return readable ? s : encodeSegment(s);
      const name = s.replace(/[[\].]/g, "");
      const first = unprefixed && i === 1;
      if (s.startsWith("[[")) return first ? `:${name}(${localeFreeSegment(heads)})?` : `:${name}?`;
      if (s.startsWith("[..."))
        return `:${name}${catchAllPattern(template, first ? heads : undefined)}`;
      return first ? `:${name}(${localeFreeSegment(heads)})` : `:${name}()`;
    })
    .join("/");
}

/**
 * A path read loosely, for the overlap checks: literals lower-cased (vue-router matches a
 * static segment in any case unless the record is case-sensitive), every segment the module
 * cannot read as a template (`post-:id()`, `:id(\\d+)`) a parameter, a repeated one a
 * catch-all, parameters renamed so two never clash.
 */
function loose(path: string): Template | undefined {
  if (path === "/") return undefined;
  const segments = path.split("/").slice(1);
  const out: string[] = [];
  for (const [i, s] of segments.entries()) {
    const variable = /^:\w+\?$/.test(s) || (/[*+?]$/.test(s) && s.includes(":"));
    // A variable-length segment that is not the last: from here on the
    // path is read as a catch-all, an over-approximation of what it matches.
    if (variable && i < segments.length - 1) {
      out.push(`[...p${i}]`);
      break;
    }
    if (/^:\w+\?$/.test(s)) out.push(`[[p${i}]]`);
    else if (/[*+]$/.test(s) && s.includes(":")) out.push(`[...p${i}]`);
    else if (s.includes(":")) out.push(`[p${i}]`);
    else {
      try {
        out.push(decodeURIComponent(s).toLowerCase());
      } catch {
        out.push(s.toLowerCase());
      }
    }
  }
  const t = parseTemplate("/" + out.join("/"), true);
  return Array.isArray(t) ? undefined : t;
}
function looseTemplate(template: string): Template | undefined {
  const out = template
    .split("/")
    .slice(1)
    .map((s, i) =>
      s.startsWith("[[")
        ? `[[p${i}]]`
        : s.startsWith("[...")
          ? `[...p${i}]`
          : s.startsWith("[")
            ? `[p${i}]`
            : s.toLowerCase(),
    );
  const t = parseTemplate("/" + out.join("/"), true);
  return Array.isArray(t) ? undefined : t;
}

const join = (parent: string, child: string) =>
  child.startsWith("/") ? child : child ? (parent === "/" ? "" : parent) + "/" + child : parent;
const toArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

/** A source record with its full source paths, resolved through the parent chain. */
interface Source {
  page: NuxtPage;
  /** the parent's absolute path ("/" at the top) */
  parent: string;
  /** the absolute vue-router path */
  path: string;
  /** the template of `path`, or undefined */
  template?: string;
  children: Source[];
}

/**
 * The module adds each locale's prefix itself, so a page with a parameter named
 * `locale` (`[locale]` in its file path, or `:locale` in its route path) is a build error naming
 * it, in every mode (it was removed without a word). `:localeId` is another name.
 */
export function checkLocalePages(pages: readonly NuxtPage[], parent = "/"): void {
  for (const page of pages) {
    const path = join(parent, page.path);
    if (/(?:^|\/):locale(?:$|[/?+*()])/u.test(page.path) || page.file?.includes("[locale]"))
      throw routeError(
        "locale_page",
        page.file ? `The page ${relPath(page.file)}` : `The page ${JSON.stringify(path)}`,
        ": rename the parameter, or move the page out of the `[locale]` directory; the module adds each locale's prefix itself.",
      );
    checkLocalePages(page.children ?? [], path);
  }
}

/** A template the core reads (a non-final variable segment is not one). */
const readable = (t: string | undefined): t is string =>
  t !== undefined && !Array.isArray(parseTemplate(t, true));

function sources(pages: NuxtPage[], parent: string): Source[] {
  return pages.map((page) => {
    const path = join(parent, page.path);
    return {
      page,
      parent,
      path,
      template: toTemplate(path),
      children: sources(page.children ?? [], path),
    };
  });
}

function walk(list: Source[], fn: (s: Source) => void) {
  for (const s of list) {
    fn(s);
    walk(s.children, fn);
  }
}

const relPath = (file?: string) =>
  file ? `\`${file.replace(/^.*?\/pages\//, "pages/")}\`` : "a page";

/**
 * Build-time checks of the map against the pages, and the effective
 * map: the user's map plus every page outside it that intersects a record or key of it,
 * listed as `{}`. Overlaps are judged case-insensitively, as vue-router matches a page that
 * is not case-sensitive.
 */
export function checkPages(
  roots: Source[],
  o: RouteOptions,
  unprefixed: readonly string[],
): PathnamesMap {
  const { pathnames, locales } = o;
  const keys = Object.keys(pathnames);
  const records: Template[] = [];
  const add = (t: string) => {
    const l = looseTemplate(t);
    if (l) records.push(l);
  };
  for (const key of keys) {
    add(key);
    for (const value of Object.values(pathnames[key] || {})) if (value) add(value);
  }
  const overlaps = (l: Template | undefined) => !!l && records.some((r) => intersects(l, r));
  const all: Source[] = [];
  walk(roots, (s) => all.push(s));
  // Names over the whole tree, children included, before generation.
  const named = new Map<string, Source>();
  for (const s of all) {
    const name = s.page.name;
    if (!name) continue;
    const parsed = parseRouteName(name, locales);
    if (parsed.locale || name.endsWith("___default")) {
      throw routeError(
        "name_suffix",
        `The route name "${name}" of ${relPath(s.page.file)}`,
        `: rename it with \`definePageMeta({ name })\` so that it does not end in "___<locale>" or "___default".`,
      );
    }
    const other = named.get(name);
    if (other) {
      throw routeError(
        "duplicate_name",
        `The route name "${name}" of ${relPath(s.page.file)}`,
        ` (${relPath(other.page.file)}): give one of them its own name with \`definePageMeta({ name })\`.`,
      );
    }
    named.set(name, s);
  }
  // Listed until nothing more overlaps: a page that overlaps a listed page is registered
  // case-sensitive like it, or vue-router's bonus for a case-sensitive static segment would
  // rank the listed page above it.
  const effective: PathnamesMap = { ...pathnames };
  const listed: Record<string, Source> = {};
  for (let more = true; more;) {
    more = false;
    for (const s of all) {
      const t = s.template;
      if (!readable(t) || t === "/" || t in effective || !overlaps(looseTemplate(t))) continue;
      effective[t] = {};
      listed[t] = s;
      add(t);
      more = true;
    }
  }
  // After listing: a page the module cannot read beside a listed one (a root catch-all) is
  // judged too.
  for (const s of all) {
    if (!readable(s.template) && s.path !== "/" && overlaps(loose(s.path))) {
      const entry = keys.find((k) => {
        const l = loose(s.path);
        return (
          !!l &&
          [k, ...Object.values(pathnames[k] || {})].some(
            (t) => typeof t === "string" && intersects(l, looseTemplate(t)!),
          )
        );
      });
      throw routeError(
        "unsupported_page",
        `${relPath(s.page.file)} ("${s.path}")`,
        ` (\`comvi.pathnames["${entry ?? keys[0]}"]\` matches the same URLs): rename the page to whole-segment parameters (\`[id].vue\`), or give it a path the map does not match.`,
      );
    }
    if (s.template && /^\/\[\[\w+\]\]$/.test(s.template)) {
      throw routeError(
        "root_optional",
        `${relPath(s.page.file)} ("${s.template}")`,
        `: it would also answer the index page's URL. Write \`[${s.template.slice(3, -2)}].vue\`.`,
      );
    }
  }
  // a page outside i18n is one top-level record, and a locale switched off
  // takes the page's record out of that locale; a nested record shares its parent's, so
  // neither can carry children, and a child cannot leave i18n alone.
  // A section leaves i18n whole: every page of a top-level subtree `false`, or none.
  const isOut = (s: Source) => s.template !== undefined && pathnames[s.template] === false;
  for (const root of roots) {
    const nodes: Source[] = [];
    walk([root], (n) => nodes.push(n));
    const out = nodes.filter(isOut).length;
    if (out && out !== nodes.length) {
      throw routeError(
        "false_nested",
        `${relPath(root.page.file)} ("${root.path}")`,
        `: nested pages share their parent's route, so a section leaves i18n whole. List every page under "${root.path}" as \`false\`, or none.`,
      );
    }
  }
  for (const s of all) {
    const entry = s.template === undefined ? undefined : pathnames[s.template];
    if (entry && s.children.length > 0 && Object.values(entry).includes(false)) {
      throw routeError(
        "false_nested",
        `${relPath(s.page.file)} ("${s.template}")`,
        `: nested pages share their parent's route, so a page with child pages is in every locale or in none. Take the locale's \`false\` out, or take the whole section out of i18n.`,
      );
    }
  }
  for (const key of keys) {
    if (!all.some((s) => s.template === key)) {
      throw routeError(
        "missing_page",
        `\`comvi.pathnames["${key}"]\``,
        `: add the page, or remove the key from \`comvi.pathnames\`.`,
      );
    }
  }
  if (Object.keys(listed).length) {
    try {
      checkPathnames(effective, locales, "@comvi/nuxt", {
        emptyRest: true,
        unprefixed,
        prefixes: o.localePrefixes,
        domains: o.domains,
        defaultLocale: o.defaultLocale,
      });
    } catch (error) {
      const key = Object.keys(listed).find((k) => (error as Error).message.includes(`["${k}"]`));
      if (!key) throw error;
      throw routeError(
        "listed_page",
        `${relPath(listed[key]!.page.file)} ("${key}")`,
        `, and the map then fails: ${(error as Error).message.replace("[@comvi/nuxt] ", "")} Add the page to \`comvi.pathnames\` with the paths it should have, or change its path.`,
      );
    }
  }
  // Every alias of every page, against every record and key. A
  // LITERAL alias that overlaps the map is accepted only where it cannot take another page's
  // URL: in every locale the core reads it as no page, or as a page whose URL there is the
  // alias itself and whose record is not all-literal (vue-router ranks the static alias above
  // that dynamic record; the identity check leaves alias routes alone).
  const c = compilePathnames(effective, true);
  for (const s of all) {
    for (const alias of toArray(s.page.alias)) {
      if (typeof alias !== "string" || isExternalTarget(alias)) continue;
      const absolute = join(s.parent, alias);
      if (splitLocalePrefix(absolute, locales, o.localePrefixes).locale !== undefined) {
        throw routeError(
          "alias_locale",
          `The alias "${alias}" of ${relPath(s.page.file)}`,
          `: the module gives every locale its own URL; write the alias without the locale, or remove it.`,
        );
      }
      if (!overlaps(loose(absolute))) continue;
      const literal = !absolute.includes(":");
      const owned =
        literal &&
        !!c &&
        locales.every((locale) => {
          const r = resolvePath(c, absolute, locale, unprefixed, locale);
          if (!r) return true;
          if (r.t !== 0) return false;
          const record =
            (effective[r.key] && (effective[r.key] as Record<string, string>)[locale]) || r.key;
          return pathOf(c, r, locale) === encodePath(absolute) && /[[\]]/.test(record);
        });
      if (!owned) {
        throw routeError(
          "alias_overlap",
          `The alias "${alias}" of ${relPath(s.page.file)}`,
          literal
            ? `: in some locale that URL is a page of \`comvi.pathnames\` (or another locale's path of one). Give the alias a path no page of the map answers.`
            : `: an alias with parameters cannot sit on the URLs of \`comvi.pathnames\`. Give it a literal path, or a path the map does not match.`,
        );
      }
    }
  }
  return effective;
}

/**
 * The top-level keys of the object literals `definePageMeta({ … })` passes, comments and strings
 * skipped: plain, quoted and shorthand keys and methods; a spread is `...`
 * (it cannot be read). A match is `definePageMeta(` not preceded by a name character or a dot,
 * outside clearly commented-out code: a line whose first non-blank characters are `//`, or a
 * block comment whose `/*` is the first non-blank of its line, to the first `*\/` after it (an
 * unclosed one is no comment). Lines end at `\n`, `\r\n` or `\r`. Whitespace and comments
 * between `(` and the argument are skipped; an argument that is not an object literal (a
 * variable, a call, a cast, or a mention in prose) gives no keys and no error. Read are the
 * first match whose argument is an object literal, wherever it stands (a comment after code, a
 * string, a template or JSX text included), and every later match that starts its line, so an
 * earlier mention hides no real call and a later mention inside a line is not taken for one.
 */
export function metaKeys(code: string): string[] {
  const call = /(?<![\w$.])definePageMeta\s*\(/g;
  /** Block comments that open a line: `[their /*, their first *\/]`. */
  const comments: [number, number][] = [];
  for (const m of code.matchAll(/(?:^|[\n\r])[^\S\n\r]*\/\*/g)) {
    const open = m.index + m[0].length - 2;
    const close = code.indexOf("*/", open + 2);
    if (close >= 0) comments.push([open, close]);
  }
  const keys: string[] = [];
  let read = false;
  for (let m: RegExpExecArray | null; (m = call.exec(code));) {
    const t = m.index;
    const lineStart = Math.max(code.lastIndexOf("\n", t), code.lastIndexOf("\r", t)) + 1;
    const before = code.slice(lineStart, t);
    if (/^\s*\/\//.test(before)) continue;
    if (comments.some(([open, close]) => open < t && t < close)) continue;
    if (read && /\S/.test(before)) continue;
    let i = t + m[0].length;
    for (;;) {
      while (/\s/.test(code[i] ?? "")) i++;
      if (code.startsWith("/*", i)) {
        const close = code.indexOf("*/", i + 2);
        if (close < 0) break;
        i = close + 2;
      } else if (code.startsWith("//", i)) {
        const end = code.slice(i).search(/[\n\r]/);
        i = end < 0 ? code.length : i + end;
      } else break;
    }
    if (code[i] !== "{") continue;
    keys.push(...objectKeys(code, i + 1));
    read = true;
  }
  return keys;
}

/** The top-level keys of the object literal whose body starts at `i` (after its `{`). */
function objectKeys(code: string, i: number): string[] {
  let depth = 1;
  let expectKey = true;
  const keys: string[] = [];
  const skipString = (q: string) => {
    for (i++; i < code.length && code[i] !== q; i++) if (code[i] === "\\") i++;
  };
  while (i < code.length && depth > 0) {
    const ch = code[i]!;
    if (ch === "/" && code[i + 1] === "/") {
      i = code.indexOf("\n", i);
      if (i < 0) break;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      i = code.indexOf("*/", i + 2) + 2;
      if (i < 2) break;
      continue;
    }
    if (depth === 1 && expectKey && !/\s/.test(ch)) {
      expectKey = false;
      if (code.startsWith("...", i)) keys.push("...");
      else if (ch === '"' || ch === "'") {
        const start = i;
        skipString(ch);
        keys.push(code.slice(start + 1, i));
      } else {
        const m = /^[A-Za-z_$][\w$]*/.exec(code.slice(i));
        if (m) {
          keys.push(m[0]);
          i += m[0].length;
          continue;
        }
      }
    }
    if (ch === '"' || ch === "'" || ch === "`") skipString(ch);
    else if (ch === "{" || ch === "[" || ch === "(") depth++;
    else if (ch === "}" || ch === "]" || ch === ")") depth--;
    else if (ch === "," && depth === 1) expectKey = true;
    i++;
  }
  return keys;
}

/**
 * Nuxt without page-meta scanning (`experimental.scanPageMeta: false`) applies a
 * page's `definePageMeta` `name`, `path`, `alias` or `redirect` at runtime, over every route
 * the module generated from it: a build error.
 */
export function checkPageMeta(pages: NuxtPage[]): void {
  for (const page of pages) {
    if (page.file) {
      let code = "";
      try {
        code = readFileSync(page.file, "utf8");
      } catch {
        // A page without a readable file has no macro.
      }
      // A .vue file is read inside its script blocks only, as Nuxt's own scanner does.
      if (page.file.endsWith(".vue"))
        code = [...code.matchAll(/<script(?=\s|>)[^>]*>([\s\S]*?)<\/script\s*>/gi)]
          .map((m) => m[1])
          .join("\n");
      const key = metaKeys(code).find((k) => /^(name|path|alias|redirect|\.\.\.)$/.test(k));
      if (key) {
        throw routeError(
          "page_meta",
          `${relPath(page.file)} (\`${key === "..." ? "a spread" : key}\`)`,
          `: set \`experimental.scanPageMeta\` to true, or move the ${key === "..." ? "fields" : key} out of \`definePageMeta\` (a page's own file name, or \`comvi.pathnames\`).`,
        );
      }
    }
    checkPageMeta(page.children ?? []);
  }
}

/**
 * `experimental.early404` (Nuxt 4) answers a URL no page record has with a 404 in Nitro,
 * before the route middleware: `/de/about` (a key a locale renames) would never be redirected
 * A build error until the module registers those URLs.
 */
export function checkExperimental(experimental: Record<string, unknown> | undefined): void {
  if (experimental?.early404)
    throw routeError(
      "early404",
      "`experimental.early404`",
      ": Nitro would answer a key a locale renames (`/de/about`) with a 404 before the route middleware redirects it. Turn `experimental.early404` off.",
    );
}

/**
 * `nuxt generate` with domains is a build error: a static site
 * answers without a request, so there is no host to choose a domain by. `nuxi generate` sets
 * `_generate` and `nitro.static` (the same flags the module reads).
 */
export function checkGenerate(
  options: { _generate?: boolean; nitro?: { static?: boolean } },
  domains: readonly unknown[] | undefined,
): void {
  if (options._generate || options.nitro?.static)
    checkStaticBuild(domains, "@comvi/nuxt", "comvi.", "`nuxt generate`");
}

/**
 * the first segment of a URL names a locale when it is the locale's prefix (its
 * code, or its custom prefix), in any case. So no page's path, nor an alias, may begin with one
 * (its URLs would be read as that locale's), and no prefix may be a path the route middleware
 * leaves alone (`/api…`, `/_nuxt…`): its pages would never be routed. `pages` are the source
 * records (children by their absolute paths). Aliases keep their own rules.
 */
export function checkPrefixHeads(
  pages: readonly NuxtPage[],
  heads: readonly string[],
  never = false,
): void {
  for (const h of heads)
    if (/^(api|_nuxt)$|^__nuxt/i.test(h))
      throw routeError(
        "prefix_reserved",
        `The locale prefix "/${h}"`,
        ": give the locale a custom prefix in `comvi.localePrefixes`.",
      );
  const byHead = new Map(heads.map((h) => [h.toLowerCase(), h]));
  const visit = (list: readonly NuxtPage[], parent: string) => {
    for (const page of list) {
      const path = join(parent, page.path);
      // (an alias that begins with a locale's prefix has its own rules: `alias_locale` with a
      // map, re-prefixed for each locale without one)
      const first = path.split("/")[1] ?? "";
      let text = first;
      try {
        text = decodeURIComponent(first);
      } catch {
        // as written
      }
      const head = !first.includes(":") && byHead.get(text.toLowerCase());
      if (head)
        throw routeError(
          "prefix_page",
          `The path "${path}" of ${relPath(page.file)}`,
          // under `never` a custom prefix is inert: only moving the page helps
          ` ("/${head}" names a locale): move the page${never ? "" : ", or give the locale another prefix in `comvi.localePrefixes`"}.`,
        );
      visit(page.children ?? [], path);
    }
  };
  visit(pages, "/");
}

/** `trustForwardedHost: true` without domains does nothing: an error, not a silent no-op. */
export function checkTrust(trust: unknown, domains: readonly unknown[] | undefined): void {
  if (trust === true && !domains?.length)
    throw routeError(
      "trust_without_domains",
      "`comvi.trustForwardedHost`",
      ": the host chooses a domain only with `comvi.domains`. Remove it, or add the domains.",
    );
}

/** The first segment of a path as written (`/api/x` → `api`); none without a leading slash. */
const firstSegment = (path: string) => (path.startsWith("/") ? path.split("/")[1] : undefined);

/**
 * Whether one render may be shared between visitors on `path` under domains: only on a path whose
 * first segment, as written, is exactly `api` or starts with `_` (`/api/**`, `/_nuxt/**`: a
 * server route, Nuxt's internals), and only when no page's path or alias (`pages`, children
 * joined; vue-router matches a page in any case) begins with that segment. A page whose first
 * segment is dynamic (`[slug].vue`, `[...slug].vue`, `[[lang]]`, `api[...rest].vue`) can answer
 * any segment, and with pages switched off (`false`) the app's router is not known: then no
 * path may share a render. Nothing else is guessed: no server handler exempts a path, no
 * pattern is matched against the pages.
 */
export function sharedRenderAllowed(pages: readonly string[] | false): (path: string) => boolean {
  const heads = pages ? pages.map((p) => firstSegment(p)?.toLowerCase()) : [];
  if (!pages || heads.some((head) => head?.includes(":"))) return () => false;
  const taken = new Set(heads);
  return (path) => {
    const head = firstSegment(path);
    return (
      head !== undefined &&
      (head === "api" || head.startsWith("_")) &&
      !taken.has(head.toLowerCase())
    );
  };
}

/**
 * Domains beside Nitro: a page is rendered for the host that asked, so with domains no render may
 * be shared between visitors. Knowable at build: a prerendered route (`nitro.prerender.routes`,
 * the crawler, a `routeRules` entry with `prerender`), and a cached one (`swr`, `isr`, `cache`,
 * `static`): Nitro's cache keys a route by its path, and its prerenderer and cache wrapper send no
 * `Host` of a domain. Each one stands only where {@link sharedRenderAllowed} says, given `pages`
 * (the page records' paths; none known yet: no page guards a segment; `false`, pages switched
 * off: nothing stands). The
 * module runs this on the config, and again on Nitro's final options before its build (a later
 * module, an inline `defineRouteRules`), once the final pages are known; a page a prerender
 * renders all the same answers an error the module turns into a build error (`checkPrerendered`).
 */
export function checkStatic(
  nitro: {
    prerender?: { routes?: readonly string[]; crawlLinks?: boolean };
    routeRules?: Record<string, Record<string, unknown> | undefined>;
  },
  domains: readonly unknown[] | undefined,
  pages: readonly string[] | false = [],
): void {
  if (!domains?.length) return;
  const fail = (where: string, why: string) => {
    throw routeError(
      "domain_shared_render",
      where,
      `: ${why} Under domains only a rule whose first segment is exactly "api" or starts with "_" (\`/api/**\`, \`/_nuxt/**\`) may share a render, only where no page's path begins with that segment, and not at all beside a page whose first segment is dynamic or with pages switched off. Remove the rule, or the domains; to cache a server route, cache inside its handler (\`defineCachedEventHandler\`).`,
    );
  };
  if (nitro.prerender?.crawlLinks)
    fail("`nitro.prerender.crawlLinks`", "the crawler prerenders the pages it finds for one host.");
  const allowed = sharedRenderAllowed(pages);
  const prerendered = "a prerendered route is one host's answer.";
  const first = (nitro.prerender?.routes ?? []).find((path) => !allowed(path));
  if (first) fail(`\`nitro.prerender.routes\` has "${first}"`, prerendered);
  for (const [path, rule] of Object.entries(nitro.routeRules ?? {})) {
    if (!rule || allowed(path)) continue;
    if (rule.prerender) fail(`\`routeRules["${path}"].prerender\``, prerendered);
    for (const key of ["swr", "isr", "cache", "static"])
      if (rule[key])
        fail(`\`routeRules["${path}"].${key}\``, "a cached route is keyed by its path.");
  }
}

/**
 * The pages a prerender refused under domains (their status text, `use-hosts`'s), as the build
 * error: `domain_static` in a static build, else the prerender named.
 */
export function checkPrerendered(
  failed: readonly { route: string; error?: { statusMessage?: string } }[],
  refused: string,
  isStatic: boolean,
): void {
  const bad = failed.filter((r) => r.error?.statusMessage?.includes(refused)).map((r) => r.route);
  if (!bad.length) return;
  const where = `\`nitro.prerender\` of ${bad.join(", ")}`;
  if (isStatic) checkStaticBuild(["prerender"], "@comvi/nuxt", "comvi.", where);
  throw routeError(
    "domain_shared_render",
    where,
    ": a prerendered page is one host's answer. Remove the page from the prerender, or the domains.",
  );
}

/**
 * The trailing slash against the framework: vue-router (`strict` off, Nuxt's default) matches
 * one trailing slash both ways, and neither Nuxt nor Nitro redirects for a slash. A strict router
 * (`router.options.strict` in nuxt.config) matches `/about/` to no page, so every URL
 * `trailingSlash: true` makes would be a 404: a build error. A `router.options.ts` file is
 * not read (named limit).
 */
export function checkRouterSlash(
  trailingSlash: boolean | undefined,
  router: { options?: { strict?: boolean } } | undefined,
): void {
  if (trailingSlash === true && router?.options?.strict === true)
    throw routeError(
      "slash_strict",
      "`comvi.trailingSlash` (true)",
      ": turn `router.options.strict` off, or set `comvi.trailingSlash: false`.",
    );
}

/**
 * `locales` (non-empty) and `defaultLocale` are required in the options Nuxt has
 * merged from the app and its layers (`nuxt.config`'s `comvi` is `Partial`, so the type cannot
 * say so); a missing one is a build error, never a warning or a silent `"en"`.
 */
export function checkRequired(options: { locales?: unknown; defaultLocale?: unknown }): void {
  if (!Array.isArray(options.locales) || options.locales.length === 0)
    throw routeError(
      "no_locales",
      "`comvi.locales`",
      ': list the app\'s locales in nuxt.config (or one layer), e.g. `locales: ["en", "de"]`.',
    );
  if (options.defaultLocale === undefined || options.defaultLocale === "")
    throw routeError(
      "no_default_locale",
      "`comvi.defaultLocale`",
      ": name the locale of a URL that names none, one of `comvi.locales`.",
    );
}

/** The part of a Nuxt layer the module reads (`nuxt.options._layers`, the app first). */
export interface NuxtLayer {
  cwd?: string;
  config?: { srcDir?: string; rootDir?: string; comvi?: Record<string, unknown> };
}

/** `comvi` keys whose value is a map: merged by key, a key from one layer. */
const LAYER_MAPS = ["pathnames", "localePrefixes"];
/**
 * Array options (dotted paths) that may come from two layers, each with the reason Nuxt's
 * concatenation is what the app means. None: every array option is one layer's.
 */
export const LAYER_MERGEABLE_ARRAYS: Readonly<Record<string, string>> = {};

/** The dotted paths of every array in a layer's `comvi` (any depth; the maps by key above). */
function arrayPaths(value: unknown, prefix: string, out: string[]): string[] {
  if (Array.isArray(value)) out.push(prefix);
  else if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype)
    for (const [k, v] of Object.entries(value)) arrayPaths(v, prefix ? prefix + "." + k : k, out);
  return out;
}

/**
 * Layers: Nuxt merges the `comvi` options of the layers with `defu` (the app's
 * value first, arrays CONCATENATED, objects merged key by key), so an array or a map set in two
 * layers reaches the module as one value neither layer wrote (a locale list with another
 * layer's codes appended; `localeDetection.order` of `["cookie"]` with a layer's sources
 * appended; one page's translations from two layers). Every array option, at any depth, must
 * come from one layer (walked, not listed), unless `LAYER_MERGEABLE_ARRAYS`
 * names it; a map is merged by its keys, each key from one layer. Other values follow Nuxt's
 * merge: the app's value first, the fields of an object one by one.
 */
export function checkLayerOptions(layers: readonly NuxtLayer[]): void {
  const name = (l: NuxtLayer) => l.config?.rootDir ?? l.cwd ?? "?";
  const fail = (where: string, owners: NuxtLayer[]) => {
    throw routeError(
      "layer_merge",
      where,
      ` (${owners.map(name).join(", ")}): set it in one layer${where.includes("[") ? ", or remove the key from all but one" : ""}.`,
    );
  };
  const arrays = new Map<string, NuxtLayer[]>();
  for (const l of layers)
    for (const path of arrayPaths(l.config?.comvi, "", []))
      if (!(path in LAYER_MERGEABLE_ARRAYS)) arrays.set(path, [...(arrays.get(path) ?? []), l]);
  for (const [path, owners] of arrays) if (owners.length > 1) fail("`comvi." + path + "`", owners);
  for (const key of LAYER_MAPS) {
    const seen = new Map<string, NuxtLayer[]>();
    for (const l of layers) {
      const map = l.config?.comvi?.[key];
      if (map && typeof map === "object")
        for (const k of Object.keys(map)) seen.set(k, [...(seen.get(k) ?? []), l]);
    }
    for (const [k, owners] of seen)
      if (owners.length > 1) fail("`comvi." + key + "[" + JSON.stringify(k) + "]`", owners);
  }
}

/**
 * The locales with unprefixed records in the route table, the first one's
 * records first: every locale under `never` (the default first); otherwise the default where
 * its URL may go without its prefix (`prefixUse` 0 or 2: `as-needed`, `prefix-and-default`).
 */
export function sharedLocales(
  o: Pick<RouteOptions, "locales" | "defaultLocale" | "localePrefix" | "domains">,
): readonly string[] {
  if (!hasPrefixes(o.localePrefix))
    return [o.defaultLocale, ...o.locales.filter((l) => l !== o.defaultLocale)];
  if (prefixUse(o.localePrefix, true) === 1) return [];
  // the top default, then each domain's default (the core's `U`): "Nuxt: the route table
  // does not depend on the host, so every locale that is a default on one domain needs both
  // routes".
  return (
    (o.domains && domainsUnprefixed(o.localePrefix, o.locales, o.defaultLocale, o.domains)) || [
      o.defaultLocale,
    ]
  );
}

/**
 * A prefixed clone of the locale's records: its URL may carry its prefix (1 or 2); with
 * domains every locale's may (a default on one domain is prefixed on another).
 */
const prefixedClone = (
  o: Pick<RouteOptions, "defaultLocale" | "localePrefix" | "domains">,
  locale: string,
): boolean =>
  o.domains
    ? hasPrefixes(o.localePrefix)
    : prefixUse(o.localePrefix, locale === o.defaultLocale) !== 0;

/**
 * The transit prefixes: the first segments the route middleware reads as a locale although no
 * page record carries them, so every URL under one is answered by the middleware and never
 * shown (a redirect to the public path, or its own 404). A named switch links there: the
 * default locale's `/en/about` under `as-needed`, every locale's `/de/about` under `never`.
 * They are the prefixes of the locales without a prefixed clone: the default locale under
 * `as-needed` without domains, every locale (its code: custom prefixes are inert) under `never`.
 *
 * The router gets ONE record for each (`transitPath`), through the module's router options and
 * not as a page: without a record vue-router warns "No match found" for every such link and
 * navigation, and Nuxt 3 shows its 404 page for a navigation there that ends before its
 * redirect (`to.matched` is empty, whatever the failure).
 */
export const transitHeads = (
  o: Pick<
    RouteOptions,
    "locales" | "defaultLocale" | "localePrefix" | "localePrefixes" | "domains"
  >,
): string[] =>
  o.locales
    .filter((locale) => !prefixedClone(o, locale))
    .map((locale) => prefixOf(locale, hasPrefixes(o.localePrefix) ? o.localePrefixes : undefined));

/**
 * The record path of a transit prefix: the prefix alone and every path under it, in any case
 * (the middleware reads a prefix in any case), below every page record (a repeated wildcard
 * ranks last in vue-router 4 and 5).
 */
export const transitPath = (head: string): string => `/${head}/:comvi(.*)*`;

/** What one pass keeps for the next: the source set, and the records it generated. */
export interface GenerateState {
  sources?: NuxtPage[];
  generated?: WeakSet<NuxtPage>;
}

/**
 * The locales that share the one unprefixed route table, the core's own list: every locale
 * under `never`; with domains, the top default and each domain's default where they have an
 * unprefixed URL; none otherwise. The module writes it into `#build/comvi.pathnames-data` and builds the table with it.
 */
export const unprefixedOf = (
  o: Pick<RouteOptions, "locales" | "defaultLocale" | "localePrefix" | "domains">,
): readonly string[] =>
  (o.domains && domainsUnprefixed(o.localePrefix, o.locales, o.defaultLocale, o.domains)) ??
  unprefixedLocales(o.localePrefix, o.locales) ??
  [];

/** The source set of a pass. */
function sourceSet(pages: NuxtPage[], state: GenerateState): NuxtPage[] {
  const generated = (state.generated ??= new WeakSet());
  if (!pages.some((p) => generated.has(p))) return pages.slice();
  // Children a pass added under a generated record join the source record it came from.
  const added = new Map<string, NuxtPage[]>();
  const collect = (list: NuxtPage[]) => {
    for (const p of list) {
      if (!generated.has(p)) continue;
      const src = (p.meta?.comvi as { src: string }).src;
      for (const child of p.children ?? []) {
        if (generated.has(child)) collect([child]);
        else {
          const into = added.get(src) ?? [];
          if (!into.some((c) => c.path === child.path && c.name === child.name)) into.push(child);
          added.set(src, into);
        }
      }
    }
  };
  collect(pages);
  const attach = (list: NuxtPage[], parent: string): NuxtPage[] =>
    list.map((p) => {
      const path = join(parent, p.path);
      // An index child has its parent's path: the parent takes what was added there.
      const extra = (p.path === "" ? [] : (added.get(path) ?? [])).filter(
        (c) => !(p.children ?? []).some((own) => own.path === c.path && own.name === c.name),
      );
      const children = p.children ? attach(p.children, path) : undefined;
      return extra.length || children !== p.children
        ? { ...p, children: [...(children ?? []), ...extra] }
        : p;
    });
  return [...attach(state.sources ?? [], "/"), ...pages.filter((p) => !generated.has(p))];
}

/**
 * Nuxt's own record for a `routeRules` redirect whose path no page answers, on Nuxt's
 * `component-stub`: a client navigation there finds a record. It is no page of the app: the rule
 * answers its path. Nuxt marks it `_sync`, which no page read from a file is.
 */
export const isRedirectStub = (page: NuxtPage): boolean =>
  !!(page as { _sync?: boolean })._sync &&
  /\/pages\/runtime\/component-stub\.\w+$/.test(page.file ?? "");

/**
 * The route table for `always` and `as-needed` with a map, in place of `pages`'
 * contents; returns the effective map and the name table. Nuxt's redirect stubs stay as they are,
 * outside the checks and the locales.
 */
export function generateRoutes(
  pages: NuxtPage[],
  o: RouteOptions,
  state: GenerateState,
): { map: PathnamesMap; tables: RouteTables } {
  const { locales, defaultLocale, localePrefix } = o;
  const stubs = pages.filter(isRedirectStub);
  const input = sourceSet(
    pages.filter((page) => !isRedirectStub(page)),
    state,
  );
  checkLocalePages(input);
  state.sources = input;
  checkPrefixHeads(input, prefixHeads(o), localePrefix === "never");
  const unprefixed = unprefixedOf(o);
  const roots = sources(input, "/");
  const map = checkPages(roots, o, unprefixed);
  const c = compilePathnames(map, true)!;
  const routing = { defaultLocale, localePrefix, localePrefixes: o.localePrefixes };
  const heads = prefixHeads(o);
  const tables: RouteTables = { names: [] };
  const routeOf = new Map<string, Map<string, string>>();
  const sourceNames = new Set<string>();
  walk(roots, (s) => s.page.name && sourceNames.add(s.page.name));
  // `prefix + path` for a record of the map in this locale, else for the source path; the
  // first dynamic segment of an unprefixed record never takes a locale code.
  const pathIn = (path: string, locale: string, prefix: string) => {
    const t = toTemplate(path);
    const page = t && t !== "/" ? map[t] : undefined;
    if (page) {
      const record = page[locale] || t!;
      return {
        path: prefix + keyToRoutePath(record, !prefix, heads, false),
        readable: prefix + keyToRoutePath(record, !prefix, heads, true),
        key: t!,
      };
    }
    if (path === "/") return { path: prefix || "/" };
    if (prefix) return { path: prefix + path };
    const free = localeFreeSegment(heads);
    return {
      path: path
        .replace(/^\/:(\w+)\(\)(?=\/|$)/, `/:$1(${free})`)
        .replace(/^\/:(\w+)\?(?=\/|$)/, `/:$1(${free})?`)
        .replace(/^\/:(\w+)\(\.\*\)[*+]$/, `/:$1${catchAllPattern("/[...x]", heads)}`),
    };
  };
  const redirectIn = (
    redirect: NuxtPage["redirect"],
    locale: string,
    from: string,
  ): NuxtPage["redirect"] => {
    // A relative target is read against the source record; the suffix is split off before
    // the prefix; a leading run of slashes left by the split is one slash.
    const local = (href: string) => {
      if (isExternalTarget(href)) return href;
      const url = new URL(href, "http://x" + from);
      const rest = splitLocalePrefix(url.pathname, locales, o.localePrefixes).rest.replace(
        /^[/\\]+/,
        "/",
      );
      return formatUrl(c, routing, rest + url.search + url.hash, locale);
    };
    if (typeof redirect === "string") return local(redirect);
    if (redirect && typeof redirect === "object") {
      const r = redirect as Record<string, unknown>;
      if (typeof r.path === "string") return { ...r, path: local(r.path) } as never;
      if (typeof r.name === "string" && sourceNames.has(r.name))
        return { ...r, name: routeOf.get(r.name)?.get(locale) ?? r.name } as never;
    }
    return redirect;
  };
  const clone = (s: Source, locale: string, prefix: string): NuxtPage | undefined => {
    // A locale `false` gets no route of the page.
    const entry = s.template === undefined || s.template === "/" ? undefined : map[s.template];
    if (entry && entry[locale] === false) return;
    const { path, key, readable } = pathIn(s.path, locale, prefix);
    const source = s.page.name;
    let name: string | undefined;
    if (source) {
      name = routeNameOf(source, locale, !!prefix, !prefix && locale !== defaultLocale);
      let byLocale = routeOf.get(source);
      if (!byLocale) routeOf.set(source, (byLocale = new Map()));
      byLocale.set(locale, name);
      tables.names.push([name, [source, key ?? "", locale]]);
    }
    const alias = toArray(s.page.alias).map((a) =>
      typeof a !== "string" || isExternalTarget(a)
        ? a
        : pathIn(join(s.parent, a), locale, prefix).path,
    );
    // A literal outside ASCII is registered encoded and, as an alias, readable: Nuxt 3 (the
    // 3.12.3 floor included: without the alias its direct entry of `/uk/про-нас` is no page)
    // hands vue-router the DECODED path and Nuxt 4 the encoded one, on the same matcher.
    if (readable && readable !== path) alias.unshift(readable);
    const page = {
      ...s.page,
      path,
      name,
      ...(alias.length
        ? { alias: Array.isArray(s.page.alias) || alias.length > 1 ? alias : alias[0] }
        : {}),
      meta: { ...s.page.meta, comvi: { src: s.path, locale, ...(key ? { key } : {}) } },
      children: s.children.flatMap((child) => {
        const page = clone(child, locale, prefix);
        return page ? [page] : [];
      }),
    } as NuxtPage;
    state.generated!.add(page);
    return page;
  };
  // A page `false` is ONE record at its key path in every mode, never cloned: an
  // unprefixed record of the map (case-sensitive, the core's first-segment and tail rules),
  // named by its source name, its alias and redirect as written.
  const outside = (s: Source): NuxtPage => {
    const key = s.template!;
    const source = s.page.name;
    if (source) tables.names.push([source, [source, key, defaultLocale]]);
    const page = {
      ...s.page,
      path: keyToRoutePath(key, true, heads, false),
      meta: { ...s.page.meta, comvi: { src: s.path, locale: defaultLocale, key } },
      // A section outside i18n: its child pages, absolute, are outside it too.
      ...(s.children.length ? { children: s.children.map(outside) } : {}),
    } as NuxtPage;
    state.generated!.add(page);
    return page;
  };
  const clones: [Source, NuxtPage][] = [];
  const out: NuxtPage[] = [];
  for (const s of roots) if (s.template && map[s.template] === false) out.push(outside(s));
  // host-independent, by the core's policy (`prefixUse`): a prefixed clone for
  // every locale whose URL may carry its prefix (the default under `prefix-and-default` too);
  // unprefixed records for the locales that may go without one (`shared`: the default, every
  // locale under `never`), the first one's records, then each other locale's where its paths
  // differ from every record already there (one record per path).
  const shared = sharedLocales(o);
  const signature = (s: Source, locale: string): string =>
    pathIn(s.path, locale, "").path + "(" + s.children.map((c) => signature(c, locale)) + ")";
  const seen = new Map<Source, Set<string>>();
  const unprefixedClones: NuxtPage[] = [];
  const order =
    shared.length > 1 ? [...shared, ...locales.filter((l) => !shared.includes(l))] : locales;
  for (const locale of order) {
    // The prefixed clone first: where a locale has both (`prefix-and-default`), its name table
    // entry for the page is then the unprefixed, public one.
    if (prefixedClone(o, locale))
      for (const s of roots) {
        if (s.template && map[s.template] === false) continue;
        const page = clone(s, locale, `/${prefixOf(locale, o.localePrefixes)}`);
        if (page) clones.push([s, page]);
      }
    if (!shared.includes(locale)) continue;
    for (const s of roots) {
      if (s.template && map[s.template] === false) continue;
      if (shared.length > 1) {
        const own = signature(s, locale);
        const paths = seen.get(s) ?? new Set<string>();
        seen.set(s, paths);
        if (paths.has(own)) continue;
        paths.add(own);
      }
      const page = clone(s, locale, "");
      if (page) {
        clones.push([s, page]);
        unprefixedClones.push(page);
      }
    }
  }
  // Where several locales share the unprefixed table, a cloned root's children keep no copy of
  // a path already in it (its child of the same path in an earlier locale answers it): no dead
  // record. Only a path an EARLIER root took counts: an index child has its own parent's path.
  // Leaves first, at any depth: a layout whose path is taken stays while a descendant of it has a
  // path of its own here (a page renamed in this locale below a layout that is not).
  if (shared.length > 1) {
    const taken = new Set<string>();
    const aliases = new Set<string>();
    const dropped = new Set<string>();
    const prune = (page: NuxtPage, root: boolean, before: ReadonlySet<string>): boolean => {
      if (page.children) page.children = page.children.filter((c) => prune(c, false, before));
      if (!root && before.has(page.path) && !page.children?.length) {
        if (page.name) dropped.add(page.name);
        return false;
      }
      taken.add(page.path);
      // An alias an earlier record has is dead here (the first record answers it).
      if (page.alias !== undefined) {
        const own = [page.alias].flat().filter((a) => typeof a !== "string" || !aliases.has(a));
        for (const a of own) if (typeof a === "string") aliases.add(a);
        if (own.length) page.alias = Array.isArray(page.alias) || own.length > 1 ? own : own[0];
        else delete page.alias;
      }
      return true;
    };
    for (const page of unprefixedClones) prune(page, true, new Set(taken));
    tables.names = tables.names.filter(([name]) => !dropped.has(name));
  }
  // Redirects last: a `{ name }` target needs every clone's name. A child switched off in
  // the clone's locale has no record there: the source children are matched by source path.
  const fix = (s: Source, page: NuxtPage) => {
    const { locale } = page.meta!.comvi as { locale: string };
    if (s.page.redirect !== undefined) page.redirect = redirectIn(s.page.redirect, locale, s.path);
    for (const child of page.children ?? []) {
      const src = (child.meta!.comvi as { src: string }).src;
      fix(
        s.children.find((c) => c.path === src)!,
        child,
      );
    }
  };
  for (const [s, page] of clones) fix(s, page);
  pages.splice(0, pages.length, ...out, ...clones.map(([, page]) => page), ...stubs);
  return { map, tables };
}
