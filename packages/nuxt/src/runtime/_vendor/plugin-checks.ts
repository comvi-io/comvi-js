// GENERATED from packages/locale-routing/src/plugin-checks.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { routingError } from "./validate";
import { isSiteOrigin, PREFIX_MODES } from "./url";

// ---------------------------------------------------------------------------
// The configuration checks of the built-in plugins (`domains`, `alternateLinks`):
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
 * Check `routing.domains`: each entry an object with
 * `domain` (a host, unique without case), `defaultLocale` (one of its `locales`) and a
 * non-empty `locales` of configured locales; `localePrefix` (the domain's own mode, one of the
 * four) where the adapter has it (`modes`: Next), else `later` (Nuxt); any other key is
 * unknown. The top `locales` are the union: a locale in no domain is an
 * error. Undefined or `[]`: no domains, nothing to check. `prefix`: how the app wrote the
 * options' place (`"comvi."` in Nuxt).
 */
export function validateDomains(
  domains: unknown,
  locales: readonly string[],
  pkg: string,
  prefix = "",
  modes = false,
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
      if (key === "localePrefix") {
        if (!modes) throw routingError(pkg, "later", at(i, key));
        const mode = record[key];
        if (mode !== undefined && !PREFIX_MODES.includes(mode as string))
          throw routingError(
            pkg,
            "invalid_value",
            at(i, key),
            " " + PREFIX_MODES.map((m) => '"' + m + '"').join(", "),
          );
      } else if (!DOMAIN_KEYS.includes(key)) throw routingError(pkg, "unknown_key", at(i, key));
    }
    const { domain, defaultLocale, locales: own } = record;
    const problem = hostProblem(domain);
    if (problem !== undefined)
      // The value is not printed: a full URL in its place may carry a password or a token.
      throw routingError(pkg, "domain_host", at(i, "domain"), problem);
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

/**
 * The configuration check of `alternateLinks` (development and build, called by
 * {@link checkUse} and Nuxt's module, never shipped by the plugin value): without `domains`,
 * `origin` a site origin ({@link isSiteOrigin}); with them, no `origin`.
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
  const ok = withDomains
    ? origin === undefined
    : typeof origin === "string" && isSiteOrigin(origin);
  // The value is never printed: a rejected origin may carry a password.
  if (!ok) throw routingError(pkg, "link_origin", place);
}
