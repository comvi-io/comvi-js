/**
 * The ONE table of hostile hrefs and request paths for the URL helpers of every adapter
 * (the shared core, `@comvi/next`, `@comvi/nuxt`), and the ONE check of what they emit.
 *
 * A path the app passes to a link or redirect helper may come from the visitor (a
 * `?next=` parameter checked only with `startsWith("/") && !startsWith("//")`). Whatever
 * it holds, the URL a helper emits, parsed against the page's origin, must stay on that
 * origin (or on a configured domain), its pathname must start with exactly one `/`, and
 * where the locale is prefixed the pathname must stay under the prefix: dot segments,
 * decoded or percent-encoded (`%2e` is a dot to a URL parser), backslashes and TAB/CR/LF
 * never take it out.
 *
 * The check parses (`new URL`), it never compares text: what matters is where a browser
 * goes, not how the string looks.
 */

/** String hrefs: dot segments in every spelling, backslashes, control bytes, suffixes. */
export const HOSTILE_HREFS: readonly string[] = [
  "/..//evil.com",
  "/.//evil.com",
  "/a/..//evil.com",
  "/%2e%2e//evil.com",
  "/%2E%2E//evil.com",
  "/.%2e//evil.com",
  "/%2E.//evil.com",
  "/%2e//evil.com",
  "/./",
  "/../",
  "/.",
  "/..",
  "/...",
  "/a/..",
  "/a/.",
  "/a/./b/",
  "/....//evil.com",
  "/../../..//evil.com",
  "/a/b/../../..//x",
  "/a/../..//../evil.com",
  "/..\\evil.com",
  "/\\..//evil.com",
  "/\\/evil.com",
  "/.\\.//evil.com",
  "/.\t.//evil.com",
  "/..\t//evil.com",
  "/\t/evil.com",
  "/.\n.//evil.com",
  "/\r..//evil.com",
  "/..//evil.com?next=//evil.com",
  "/..//evil.com#//evil.com",
  "/about?next=//evil.com#//x",
  "/de/..//evil.com",
  "/de/../..//evil.com",
  "/de/%2e%2e//evil.com",
  "/de/./..//evil.com",
  // A URL parser trims trailing C0 controls and spaces first, so a dot segment followed by one
  // is a dot segment to the browser.
  "/.. ",
  "/. ",
  "/.%2e\u0000",
  "/a/..\u001f",
  "/..\u0000 \u0007",
  "/x/.%2E \u0000",
];

/** Object hrefs (Next's URL object, Nuxt's route location): a pathname plus a suffix. */
export const HOSTILE_OBJECTS: readonly {
  pathname: string;
  search?: string;
  hash?: string;
  query?: Record<string, string>;
}[] = [
  { pathname: "/..//evil.com" },
  { pathname: "/%2e%2e//evil.com", search: "?a=//b" },
  { pathname: "/.//evil.com", hash: "//x" },
  { pathname: "/a/b/../../..//x", query: { q: "//y" } },
  { pathname: "/..\\evil.com?x=//y#//z" },
];

/**
 * Request paths with dot segments, as a raw HTTP client can send them (a browser resolves
 * them before it sends; a server's URL parser may or may not).
 */
export const HOSTILE_REQUESTS: readonly string[] = [
  "/de/..//evil.com",
  "/de/%2e%2e//evil.com",
  "/de/%2E%2E/%2e%2e//evil.com",
  "/..//evil.com",
  "/%2e%2e//evil.com",
  "/./de//evil.com",
  "/de/a/../..//evil.com",
  "/de/.%2e//evil.com",
];

export const BASE = "https://app.test";

/**
 * What an emitted URL must be: no backslash; parsed against {@link BASE}, on an allowed
 * origin (`BASE`'s, or a configured domain's for an absolute URL), a pathname that starts
 * with exactly one `/`, and, when `prefix` is given (`/de`), the pathname is the prefix or
 * under it. Returns the failure, or `undefined`.
 */
export function unsafe(
  emitted: string,
  prefix?: string,
  origins: readonly string[] = [BASE],
): string | undefined {
  if (emitted.includes("\\")) return `${JSON.stringify(emitted)} has a backslash`;
  if (/[\t\n\r]/.test(emitted)) return `${JSON.stringify(emitted)} has a TAB, CR or LF`;
  const url = new URL(emitted, BASE + "/x/y/");
  if (!origins.includes(url.origin))
    return `${JSON.stringify(emitted)} leaves the origin (${url.origin})`;
  if (!/^\/(?!\/)/.test(url.pathname))
    return `${JSON.stringify(emitted)}: the pathname ${url.pathname} does not start with one /`;
  if (prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + "/"))
    return `${JSON.stringify(emitted)}: the pathname ${url.pathname} leaves the prefix ${prefix}`;
  return undefined;
}
