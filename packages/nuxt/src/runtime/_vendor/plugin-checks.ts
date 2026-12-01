// GENERATED from packages/locale-routing/src/plugin-checks.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { routingError } from "./validate";

// ---------------------------------------------------------------------------
// The configuration checks of the built-in plugins (5.4 `domains`, 5.9 `alternateLinks`):
// development and build only, called by `checkUse` (Next) and the Nuxt module, never by a
// plugin value. A module of checks, not of behaviour: an app's production bundle reaches them
// only through a check it runs (Next's server `defineRouting` at build time).
// ---------------------------------------------------------------------------

const DOMAIN_KEYS = ["domain", "defaultLocale", "locales"];
const NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

/**
 * Why a configured host can never be a browser's `Host`, or `undefined` when it can:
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
    throw routingError(
      pkg,
      "invalid_type",
      "`" + prefix + "domains`",
      " a list of `{ domain, defaultLocale, locales }`",
    );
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
      throw routingError(
        pkg,
        "invalid_type",
        at(i, "locales"),
        " a non-empty list of locale codes",
      );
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

const ORIGIN =
  /^https?:\/\/[a-z0-9.-]+(?::(\d{1,5}))?$|^https?:\/\/\[[0-9a-f:]+\](?::(\d{1,5}))?$/i;

/**
 * The configuration check of `alternateLinks` (5.9; development and build, called by
 * {@link checkUse} and Nuxt's module, never shipped by the plugin value): without `domains`,
 * `origin` an `http(s)` origin with no path and no scheme's own port; with them, no `origin`.
 * Else `link_origin`, at `place`: how the adapter's app writes the option (Next's
 * `alternateLinks({ origin })`, Nuxt's `comvi.alternateLinks.origin`).
 */
export function checkLinkOrigin(
  origin: string | undefined,
  routing: { readonly domains?: readonly unknown[] },
  pkg: string,
  place = "`alternateLinks({ origin })`",
): void {
  const withDomains = !!(routing.domains && routing.domains.length);
  const m = origin === undefined ? undefined : ORIGIN.exec(origin);
  const port = m && Number(m[1] || m[2] || 1);
  const ok = withDomains
    ? origin === undefined
    : !!m && port! >= 1 && port! <= 65535 && !/:(80|443)$/.test(origin!);
  if (!ok)
    throw routingError(
      pkg,
      "link_origin",
      place + (origin === undefined ? "" : " (" + JSON.stringify(origin) + ")"),
    );
}
