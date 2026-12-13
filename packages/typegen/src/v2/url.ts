/**
 * The API server as a message names it: scheme, host and port only. A path, query or fragment
 * may hold a gateway token, so no message prints them.
 */
export function serverOf(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return "the API server";
  }
}

/**
 * `text` with every URL, `/path` and `?query` in it replaced: a server's error message or a
 * network error may repeat the address, the route or one parameter it was asked for, token and all.
 * Each `name=value` in the query of `urls` (the request, the configured base) is replaced too,
 * wherever it stands.
 */
export function scrubUrls(text: string, ...urls: string[]): string {
  // A known pair goes first, as a mark the later passes keep inside their token.
  let marked = text;
  const pairs = [...new Set(urls.flatMap(queryPairs))].sort((a, b) => b.length - a.length);
  for (const pair of pairs) marked = marked.split(pair).join(PAIR);
  return replaceSchemeUrls(marked)
    .replace(
      /(^|[\s:="'([])\/[^\s"'<>]*/g,
      (match: string, before: string) => `${before}<path>${closing(match.slice(before.length))}`,
    )
    .replace(/[?&][^\s"'<>=&?]+=[^\s"'<>]*/g, "<query>")
    .split(PAIR)
    .join("<query>");
}

const PAIR = "\u0001";

/**
 * The `)` and `]` a path token ends with when the token opens none: they close the text around
 * the path, as in `(see /docs)`. Everything else in the token, brackets included, is the path.
 */
function closing(token: string): string {
  if (token.includes("(") || token.includes("[")) return "";
  let end = token.length;
  while (end > 1 && (token[end - 1] === ")" || token[end - 1] === "]")) end--;
  return token.slice(end);
}

/**
 * The `name=value` pairs of a URL's query, as sent and decoded; empty values are skipped. A `?`
 * separates pairs too: with a query in the base URL, the route and its own query follow it.
 */
function queryPairs(url: string): string[] {
  let search: string;
  try {
    search = new URL(url).search.slice(1);
  } catch {
    return [];
  }
  const pairs: string[] = [];
  for (const raw of search.split(/[&?]/)) {
    const at = raw.indexOf("=");
    if (at <= 0 || at === raw.length - 1) continue;
    pairs.push(raw);
    try {
      pairs.push(decodeURIComponent(raw.replace(/\+/g, " ")));
    } catch {
      // A malformed escape: the pair as sent is enough.
    }
  }
  return pairs;
}

const isLetter = (c: number): boolean => (c | 0x20) >= 0x61 && (c | 0x20) <= 0x7a;
const isSchemeChar = (c: number): boolean =>
  isLetter(c) || (c >= 0x30 && c <= 0x39) || c === 0x2b || c === 0x2e || c === 0x2d;
const endsUrl = (ch: string): boolean => /[\s"'<>]/.test(ch);

/**
 * `scheme://…` replaced by `<url>`, as `/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*\/gi` would, in one pass:
 * the text comes from a server, and that regex rescans a long run of letters with no `://`.
 */
function replaceSchemeUrls(text: string): string {
  let out = "";
  let from = 0;
  let search = 0;
  for (;;) {
    const at = text.indexOf("://", search);
    if (at < 0) break;
    let start = at;
    while (start > from && isSchemeChar(text.charCodeAt(start - 1))) start--;
    while (start < at && !isLetter(text.charCodeAt(start))) start++;
    if (start === at) {
      search = at + 1;
      continue;
    }
    let end = at + 3;
    while (end < text.length && !endsUrl(text[end]!)) end++;
    out += `${text.slice(from, start)}<url>`;
    from = search = end;
  }
  return out + text.slice(from);
}
