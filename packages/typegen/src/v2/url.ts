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
 */
export function scrubUrls(text: string): string {
  return replaceSchemeUrls(text)
    .replace(/(^|[\s:="'([])\/[^\s"'<>)\]]*/g, "$1<path>")
    .replace(/[?&][^\s"'<>=&?]+=[^\s"'<>]*/g, "<query>");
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
