// GENERATED from packages/locale-routing/src/domains.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { routingError } from "./validate";
import {
  finishUrl,
  hasPrefixes,
  prefixUse,
  type Dest,
  type DestOf,
  type LocalePrefixMode,
  type RoutingShape,
} from "./url";
import type { RequestInfo, RequestScope, RoutingPlugin } from "./plugins";
import { requestHost } from "./host";
import { builtin } from "./brand";

/** Defined by `@comvi/next`'s two builds; absent elsewhere. */
declare const __DEV__: boolean | undefined;

// ---------------------------------------------------------------------------
// Domains (routing contract 5.4, design note A.2 `Dest`, B.7): data in `routing.domains`,
// behaviour in this module, which an app without domains never imports (zero bytes for the
// unused: Next attaches it through `use: [domains]`, Nuxt's build template by the module key).
// Pure functions: the host is passed in, the adapters read the request.
// ---------------------------------------------------------------------------

/** One entry of `routing.domains` (routing contract 2.1, 5.4). */
export interface DomainConfig {
  /**
   * The host this domain answers on, with a port where it is not the protocol's own:
   * `example.de`, `localhost:3001`. No scheme, no path. Compared exactly, port included,
   * without case.
   */
  readonly domain: string;
  /** The locale without a prefix on this domain; one of its `locales`. */
  readonly defaultLocale: string;
  /** The locales this domain serves (the default among them); each one of the top `locales`. */
  readonly locales: readonly string[];
}

const DOMAIN_KEYS = ["domain", "defaultLocale", "locales"];
const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const NAME = new RegExp("^" + LABEL + "(?:\\." + LABEL + ")*$", "i");

/**
 * Why a configured host can never be a browser's `Host` (review N2), or `undefined` when it can:
 * an ASCII name (non-ASCII: punycode) or a bracketed IPv6 address as a URL writes it, with an
 * optional port 1–65535 that is not a scheme's own (80, 443: a browser never sends it). `""`:
 * not a host at all.
 */
function hostProblem(value: unknown): string | undefined {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex -- the ASCII range is the rule
  if (/[^\u0000-\u007f]/.test(value)) return ": write a non-ASCII name in punycode (xn--…)";
  const m = /^(\[[^\]]*\]|[^:[\]]+)(?::(\d+))?$/.exec(value);
  if (!m) return "";
  const [, name, port] = m;
  if (port !== undefined) {
    const n = Number(port);
    if (!(n >= 1 && n <= 65535) || String(n) !== port) return ": a port is 1 to 65535";
    if (n === 80 || n === 443)
      return ": a browser never sends the port of its scheme (80, 443) in `Host`; leave it out";
  }
  if (name![0] !== "[") return NAME.test(name!) ? undefined : "";
  // IPv6, lower-case hex: eight groups, or fewer around one `::`
  const parts = name!.slice(1, -1).split("::");
  const groups = parts.map((p) => (p ? p.split(":") : []));
  const count = groups.reduce((n, g) => n + g.length, 0);
  if (
    parts.length <= 2 &&
    groups.every((g) => g.every((x) => /^[0-9a-f]{1,4}$/.test(x))) &&
    (parts.length === 2 ? count <= 7 : count === 8)
  )
    return undefined;
  return ": an IPv6 address in brackets, written as a URL writes it";
}

/**
 * Check `routing.domains` (5.4 with the critic's revision 10): each entry an object with
 * `domain` (a host, unique without case), `defaultLocale` (one of its `locales`) and a
 * non-empty `locales` of configured locales; `localePrefix` per domain is `later` (0.8 rejects
 * it); any other key is unknown. The top `locales` are the union: a locale in no domain is an
 * error. Undefined or `[]`: no domains, nothing to check. `prefix`: how the app wrote the
 * options' place (`"comvi."` in Nuxt).
 */
export function validateDomains(
  domains: unknown,
  locales: readonly string[],
  pkg: string,
  prefix = "",
): void {
  if (domains === undefined || (Array.isArray(domains) && !domains.length)) return;
  const at = (i: number, key?: string) =>
    "`" + prefix + "domains[" + i + "]" + (key ? "." + key : "") + "`";
  if (!Array.isArray(domains))
    throw routingError(pkg, "domain_entry", "`" + prefix + "domains`", ": write an array");
  const hosts = new Map<string, number>();
  const served = new Set<string>();
  domains.forEach((entry: unknown, i) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry))
      throw routingError(pkg, "domain_entry", at(i));
    const record = entry as Record<string, unknown>;
    for (const key in record) {
      if (key === "localePrefix") throw routingError(pkg, "later", at(i, key));
      if (!DOMAIN_KEYS.includes(key)) throw routingError(pkg, "unknown_key", at(i, key));
    }
    const { domain, defaultLocale, locales: own } = record;
    const problem = hostProblem(domain);
    if (problem !== undefined)
      throw routingError(
        pkg,
        "domain_host",
        at(i, "domain") + " (" + JSON.stringify(domain) + ")",
        problem,
      );
    const other = hosts.get((domain as string).toLowerCase());
    if (other !== undefined)
      throw routingError(
        pkg,
        "domain_duplicate",
        at(i, "domain"),
        " (" + at(other, "domain") + ")",
      );
    hosts.set((domain as string).toLowerCase(), i);
    if (!Array.isArray(own) || !own.length)
      throw routingError(pkg, "domain_entry", at(i, "locales"));
    for (const l of own) {
      if (!locales.includes(l as string))
        throw routingError(
          pkg,
          "unknown_locale",
          at(i, "locales") + " (" + JSON.stringify(l) + ")",
        );
      served.add(l as string);
    }
    if (!own.includes(defaultLocale))
      throw routingError(
        pkg,
        "default_locale",
        at(i, "defaultLocale") + " (" + JSON.stringify(defaultLocale) + ")",
      );
  });
  for (const l of locales)
    if (!served.has(l))
      throw routingError(
        pkg,
        "domain_missing",
        "`" + prefix + "locales` (" + JSON.stringify(l) + ")",
      );
}

/** The configured domain a host is (exact, port included, without case); `undefined`: an unknown host. */
export function domainOf(
  domains: readonly DomainConfig[],
  host: string | undefined,
): DomainConfig | undefined {
  const h = host && host.toLowerCase();
  return h ? domains.find((d) => d.domain.toLowerCase() === h) : undefined;
}

/** A locale's home: the domain where it is the default, else the first that lists it. */
export function homeOf(domains: readonly DomainConfig[], locale: string): DomainConfig | undefined {
  return (
    domains.find((d) => d.defaultLocale === locale) ||
    domains.find((d) => d.locales.includes(locale))
  );
}

/**
 * The origin of a domain's absolute URLs: the protocol (`"https:"`; in development the
 * request's, the adapter passes it), `//`, the CONFIGURED host (never request text: a
 * cross-host authority comes only from the validated list, D.5 invariant 2), the base path.
 */
const originOf = (d: DomainConfig, protocol: string, basePath = "") =>
  (protocol.endsWith(":") ? protocol : protocol + ":") + "//" + d.domain.toLowerCase() + basePath;

/**
 * THE destination of a URL in `locale` (design note A.2, E4), chosen BEFORE the prefix, which
 * {@link finishUrl} then decides by THAT destination's default (`Dest.d`):
 * - navigate (`op` 0) and a named switch (`op` 1): this host when it serves the locale (a
 *   relative URL), else the locale's home, absolute; an unknown host: as without domains;
 * - SEO (`op` 2: canonical, hreflang, `Link`): always the locale's home, absolute.
 */
export function domainDestOf(
  domains: readonly DomainConfig[],
  defaultLocale: string,
  host: string | undefined,
  protocol: string,
  basePath?: string,
): DestOf {
  const here = domainOf(domains, host);
  return (locale, op): Dest => {
    if (op !== 2 && !here) return { d: defaultLocale };
    const home = homeOf(domains, locale);
    // this host serves it, or is its home (review N3: an unvalidated config never loops here)
    if (op !== 2 && (here!.locales.includes(locale) || home === here))
      return { d: here!.defaultLocale };
    // (a locale in no domain is a configuration error; unvalidated, it stays here)
    return home
      ? { d: home.defaultLocale, o: originOf(home, protocol, basePath) }
      : { d: defaultLocale };
  };
}

/**
 * THE `Location` of a redirect to another domain (`dest.o` set): absolute on the destination
 * and ALWAYS prefixed, whatever the mode (`never` included), because the destination has no
 * cookie for the locale and its `/` would detect again: the URL carries the locale, the
 * destination selects it by its path and writes the cookie (5.4, revision 10: "the destination
 * writes"); this response writes none. The request's own path change happens in this SAME
 * response (the page's public path in the locale). Bound: such a request reaches its page in at
 * most two responses, this one and, where the locale is the destination's default under
 * `as-needed` or any locale under `never`, the destination's prefix drop that records the choice
 * (the named switch's redirect); one under `always` and `prefix_and_default`.
 *
 * It is always 307, `redirectStatusCode` notwithstanding (review N1): the locale may come from
 * the path, but the destination's next response may drop that prefix and write the cookie, which
 * a cached permanent redirect would shortcut on a later visit; a second status rule for this one
 * case is not worth it.
 */
export function domainRedirectUrl(
  routing: RoutingShape,
  path: string,
  locale: string,
  dest: Dest,
): string {
  return finishUrl({ ...routing, localePrefix: "always" }, path, locale, { dest });
}

/**
 * The locales and the default a host serves (`selectLocale`'s `scope`, D1): detection
 * chooses among them, step 4 gives the domain's default. An unknown host: `undefined` (the
 * configured ones).
 */
export function domainScope(
  domains: readonly DomainConfig[],
  host: string | undefined,
): { defaultLocale: string; locales: readonly string[] } | undefined {
  const d = domainOf(domains, host);
  return d && { defaultLocale: d.defaultLocale, locales: d.locales };
}

/**
 * `U` of design note B.1 with domains: the locales that share the one unprefixed route table.
 * Under `never` every locale; in a mode where a default has a public unprefixed URL, the top
 * `defaultLocale` and each domain's default (each once, the top first), when that is more than
 * one locale; else `undefined`. The SAME list goes to `validatePathnames` (`opts.unprefixed`,
 * so the "addresses without a prefix" rules of 2.2 apply to the domain defaults) and to
 * `resolvePath` (`unprefixed`).
 */
export function domainsUnprefixed(
  mode: LocalePrefixMode,
  locales: readonly string[],
  defaultLocale: string,
  domains: readonly DomainConfig[],
): readonly string[] | undefined {
  if (!hasPrefixes(mode)) return locales;
  if (prefixUse(mode, true) === 1) return undefined;
  const u = [...new Set([defaultLocale, ...domains.map((d) => d.defaultLocale)])];
  return u.length > 1 ? u : undefined;
}

/**
 * The `domains` behaviour, for `use: [domains]` (Next) and the build template (Nuxt): before
 * selection, the host's scope and the destination of every URL of the request; the shared
 * unprefixed table of the domain defaults. Without `routing.domains` it does nothing.
 */
export const domains: RoutingPlugin = /* @__PURE__ */ builtin<RoutingPlugin>({
  name: "domains",
  destOf: (routing, host, protocol, basePath) =>
    routing.domains && routing.domains.length
      ? domainDestOf(routing.domains, routing.defaultLocale, host, protocol, basePath)
      : undefined,
  // development and build only: Next's production build folds `__DEV__` and drops the validator
  check:
    import.meta.dev !== false
      ? (routing, pkg) => validateDomains(routing.domains, routing.locales, pkg)
      : undefined,
  setup(routing) {
    const list = routing.domains || [];
    if (!list.length) return {};
    return {
      unprefixed: domainsUnprefixed(
        routing.localePrefix,
        routing.locales,
        routing.defaultLocale,
        list,
      ),
      scope(request: RequestInfo): RequestScope {
        const host = requestHost(
          request.header("host"),
          request.header("x-forwarded-host"),
          routing.trustForwardedHost,
        );
        return {
          scope: domainScope(list, host),
          destOf: domainDestOf(
            list,
            routing.defaultLocale,
            host,
            request.protocol,
            request.basePath,
          ),
        };
      },
    };
  },
});
