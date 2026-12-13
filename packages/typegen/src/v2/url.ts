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
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, "<url>")
    .replace(/(^|[\s:="'([])\/[^\s"'<>)\]]*/g, "$1<path>")
    .replace(/[?&][^\s"'<>=&?]+=[^\s"'<>]*/g, "<query>");
}
