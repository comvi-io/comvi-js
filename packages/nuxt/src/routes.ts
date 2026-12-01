/**
 * Build time: the route table of `comvi.pathnames` (design note C.1–C.3) and the route name
 * tables the runtime reads (C.2). Never imported by the runtime.
 *
 * - Input is the SOURCE records only: every generated record carries `meta.comvi`, and a pass
 *   that receives generated records drops them and starts from the previous source set plus
 *   the records it has not seen (an `extendPages` rerun is idempotent; the probes of lot B-Nuxt
 *   saw a fresh scan on every rerun on Nuxt 3.7.0 and 4.6.2, so this is a guard).
 * - Each record's FULL source template is resolved through its parent chain; a record whose
 *   template is a key of the map (or a page the module lists, B.2) is cloned at the absolute
 *   path of its record in the locale, every other record at the absolute source path. Deeper
 *   paths inherit nothing (routing contract 2.5).
 * - Map records are registered case-sensitive (`sensitive: true`, aliases included).
 */
import type { NuxtPage } from "@nuxt/schema";
import {
  encodeSegment,
  formatUrl,
  compilePathnames,
  intersects,
  localeFreeSegment,
  parseTemplate,
  prefixUse,
  rootTail,
  splitLocalePrefix,
  validatePathnames,
  type LocalePrefixMode,
  type PathnamesMap,
  type Template,
} from "./runtime/_vendor/locale-routing";

/** The module's own build errors (C.2, C.3, B.2): one table of codes, as the core's. */
export const NUXT_ROUTE_ERRORS = {
  missing_page: "names no page of the app",
  name_suffix: "ends in a locale suffix the module reserves for its own routes",
  duplicate_name: "has the same route name as another page",
  alias_overlap: "is an alias of a page outside `comvi.pathnames` that matches the map's URLs",
  listed_page: "is outside `comvi.pathnames` and overlaps the map, so the module lists it",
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

/** `route name → [source name, key ("" off the map), locale]`, and `source name → locale → route name`. */
export interface RouteTables {
  names: Record<string, [string, string, string]>;
  routes: Record<string, Record<string, string>>;
}

export interface RouteOptions {
  pathnames: PathnamesMap;
  locales: readonly string[];
  defaultLocale: string;
  localePrefix: Exclude<LocalePrefixMode, "never">;
}

/**
 * The route name parts, parsed from the END (C.2): `___default`, then `___<L>` for a
 * configured locale; the rest is the source name, whatever it contains.
 */
export function parseRouteName(
  name: string,
  locales: readonly string[],
): { source: string; locale?: string; unprefixed: boolean } {
  let rest = name;
  const unprefixed = rest.endsWith("___default");
  if (unprefixed) rest = rest.slice(0, -"___default".length);
  for (const locale of locales) {
    if (rest.endsWith(`___${locale}`)) {
      return { source: rest.slice(0, -locale.length - 3), locale, unprefixed };
    }
  }
  return { source: unprefixed ? name : rest, unprefixed: false };
}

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
 * THE one translation of a `pathnames` template into vue-router syntax (design note C.3,
 * B1r item 12): `[x]` → `:x()`, `[[x]]` → `:x?`, `[...x]` → `:x(.*)*`; a catch-all at the
 * root matches at least one segment (`rootTail`); the first parameter of an UNPREFIXED
 * record never matches a locale code (`localeFreeSegment`); literals in the core's encoded
 * form, or `readable` as written.
 */
export function keyToRoutePath(
  template: string,
  unprefixed: boolean,
  locales: readonly string[],
  readable: boolean,
): string {
  const root = rootTail(template);
  return template
    .split("/")
    .map((s, i) => {
      if (!s.startsWith("[")) return readable ? s : encodeSegment(s);
      const name = s.replace(/[[\].]/g, "");
      if (s.startsWith("[[")) return `:${name}?`;
      if (s.startsWith("[...")) return `:${name}(.*)${root ? "+" : "*"}`;
      return unprefixed && i === 1 ? `:${name}(${localeFreeSegment(locales)})` : `:${name}()`;
    })
    .join("/");
}

const isExternal = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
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

const isLocaleRoute = (page: NuxtPage) =>
  /(?:^|\/):locale(?:$|[/?+*()])/u.test(page.path) || !!page.file?.includes("[locale]");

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
 * Build-time checks of design note B.2/C.2/C.3 and the effective map: the user's map plus
 * every page outside it that intersects a record or key of it, listed as `{}`.
 */
export function checkPages(
  roots: Source[],
  o: RouteOptions,
  unprefixed: readonly string[],
): PathnamesMap {
  const { pathnames, locales } = o;
  const keys = Object.keys(pathnames);
  const parse = (t: string) => parseTemplate(t, true) as Template;
  const records: Template[] = [];
  for (const key of keys) {
    records.push(parse(key));
    for (const value of Object.values(pathnames[key] || {})) if (value) records.push(parse(value));
  }
  const overlaps = (t: string) => {
    const p = parseTemplate(t, true);
    return !Array.isArray(p) && records.some((r) => intersects(p, r));
  };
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
      if (!t || t === "/" || t in effective || !overlaps(t)) continue;
      effective[t] = {};
      listed[t] = s;
      records.push(parse(t));
      more = true;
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
  for (const s of all) {
    if (s.template && s.template in effective) continue;
    for (const alias of toArray(s.page.alias)) {
      if (typeof alias !== "string" || isExternal(alias)) continue;
      const a = toTemplate(splitLocalePrefix(join(s.parent, alias), locales).rest);
      if (a && a !== "/" && overlaps(a)) {
        throw routeError(
          "alias_overlap",
          `The alias "${alias}" of ${relPath(s.page.file)}`,
          `: add the page to \`comvi.pathnames\` (with \`{}\`), or give the alias a path the map does not match.`,
        );
      }
    }
  }
  if (Object.keys(listed).length) {
    try {
      validatePathnames(effective, locales, "@comvi/nuxt", { emptyRest: true, unprefixed });
    } catch (error) {
      const key = Object.keys(listed).find((k) => (error as Error).message.includes(`["${k}"]`));
      if (!key) throw error;
      const e = routeError(
        "listed_page",
        `${relPath(listed[key]!.page.file)} ("${key}")`,
        `, and the map then fails: ${(error as Error).message.replace("[@comvi/nuxt] ", "")} Add the page to \`comvi.pathnames\` with the paths it should have, or change its path.`,
      );
      throw e;
    }
  }
  return effective;
}

/** What one `extendPages` pass keeps between passes. */
export interface GenerateState {
  sources?: NuxtPage[];
}

/**
 * The route table for `always` and `as-needed` with a map (C.1–C.3), in place of `pages`'
 * contents; returns the effective map and the name tables.
 */
export function generateRoutes(
  pages: NuxtPage[],
  o: RouteOptions,
  state: GenerateState,
): { map: PathnamesMap; tables: RouteTables } {
  const { locales, defaultLocale, localePrefix } = o;
  const generated = pages.some((p) => p.meta?.comvi);
  const input = (
    generated ? [...(state.sources ?? []), ...pages.filter((p) => !p.meta?.comvi)] : pages.slice()
  ).filter((p) => !isLocaleRoute(p));
  state.sources = input;
  const unprefixed = localePrefix === "as-needed" ? [defaultLocale] : [];
  const roots = sources(input, "/");
  const map = checkPages(roots, o, unprefixed);
  const c = compilePathnames(map, true)!;
  const routing = { defaultLocale, localePrefix };
  const tables: RouteTables = { names: {}, routes: {} };
  const sourceNames = new Set<string>();
  walk(roots, (s) => s.page.name && sourceNames.add(s.page.name));
  // `prefix + path` for a record of the map in this locale, else for the source path.
  const pathIn = (path: string, locale: string, prefix: string) => {
    const t = toTemplate(path);
    const page = t && t !== "/" ? map[t] : undefined;
    if (page) {
      const record = (page && page[locale]) || t!;
      return {
        path: prefix + keyToRoutePath(record, !prefix, locales, false),
        readable: prefix + keyToRoutePath(record, !prefix, locales, true),
        key: t!,
      };
    }
    if (path === "/") return { path: prefix || "/" };
    const first = /^\/:(\w+)\(\)(?=\/|$)/;
    return {
      path: prefix ? prefix + path : path.replace(first, `/:$1(${localeFreeSegment(locales)})`),
    };
  };
  const redirectIn = (redirect: NuxtPage["redirect"], locale: string): NuxtPage["redirect"] => {
    const local = (href: string) =>
      href.startsWith("/") && !isExternal(href)
        ? formatUrl(c, routing, splitLocalePrefix(href, locales).rest, locale)
        : href;
    if (typeof redirect === "string") return local(redirect);
    if (redirect && typeof redirect === "object") {
      const r = redirect as Record<string, unknown>;
      if (typeof r.path === "string") return { ...r, path: local(r.path) } as never;
      if (typeof r.name === "string" && sourceNames.has(r.name))
        return { ...r, name: tables.routes[r.name]?.[locale] ?? r.name } as never;
    }
    return redirect;
  };
  const clone = (s: Source, locale: string, prefix: string): NuxtPage => {
    const { path, key, readable } = pathIn(s.path, locale, prefix);
    const source = s.page.name;
    if (source) {
      const name = prefix ? `${source}___${locale}` : source;
      (tables.routes[source] ??= {})[locale] = name;
      tables.names[name] = [source, key ?? "", locale];
    }
    const alias = toArray(s.page.alias).map((a) =>
      typeof a !== "string" || isExternal(a)
        ? a
        : pathIn(splitLocalePrefix(join(s.parent, a), locales).rest, locale, prefix).path,
    );
    // A literal outside ASCII is registered encoded and, as an alias, readable: probe #4 saw
    // Nuxt 3.7.0 hand vue-router the DECODED path and Nuxt 4 the encoded one, on the same
    // vue-router matcher.
    if (readable && readable !== path) alias.unshift(readable);
    return {
      ...s.page,
      path,
      name: source ? tables.routes[source]![locale] : undefined,
      ...(alias.length
        ? { alias: Array.isArray(s.page.alias) || alias.length > 1 ? alias : alias[0] }
        : {}),
      meta: { ...s.page.meta, comvi: { src: s.path, locale, ...(key ? { key } : {}) } },
      ...(key ? { sensitive: true } : {}),
      children: s.children.map((child) => clone(child, locale, prefix)),
    } as NuxtPage;
  };
  const out: NuxtPage[] = [];
  const clones: [Source, NuxtPage][] = [];
  for (const locale of locales) {
    const prefix = prefixUse(localePrefix, locale === defaultLocale) === 1 ? `/${locale}` : "";
    for (const s of roots) clones.push([s, clone(s, locale, prefix)]);
  }
  // Redirects last: a `{ name }` target needs every clone's name.
  const fix = (s: Source, page: NuxtPage) => {
    const { locale } = page.meta!.comvi as { locale: string };
    if (s.page.redirect !== undefined) page.redirect = redirectIn(s.page.redirect, locale);
    s.children.forEach((child, i) => fix(child, page.children![i]!));
  };
  for (const [s, page] of clones) {
    fix(s, page);
    out.push(page);
  }
  pages.splice(0, pages.length, ...out);
  return { map, tables };
}

/** The name tables of the route table without a map (the clones lot A's generator writes). */
export function namesOf(pages: NuxtPage[], locales: readonly string[]): RouteTables {
  const tables: RouteTables = { names: {}, routes: {} };
  const visit = (list: NuxtPage[]) => {
    for (const page of list) {
      if (page.name) {
        const { source, locale } = parseRouteName(page.name, locales);
        if (locale) {
          (tables.routes[source] ??= {})[locale] = page.name;
          tables.names[page.name] = [source, "", locale];
        }
      }
      visit(page.children ?? []);
    }
  };
  visit(pages);
  return tables;
}
