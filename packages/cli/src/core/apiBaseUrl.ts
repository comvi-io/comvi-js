/**
 * The one definition of a usable API base URL (`init`, the config loader and the API client all
 * ask it, so a value one of them accepts cannot be refused by another later). The API key is
 * sent to it, and a committed `.comvirc.json` may set it: `https:`, or `http:` to this machine
 * only (`localhost`, `127.0.0.1`, `[::1]`, a local server in development); never a URL with
 * credentials in it.
 */
export function isApiUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return (
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

/** What a refused value is told it must be. */
export const API_URL_RULE = "an https URL (http only for localhost), without user:password";

/** What a message shows for a value that does not parse as a URL. */
export const NOT_A_URL = "a value that is not a URL";

/**
 * A refused value as an error message shows it: user and password, if any, left out. A value
 * that does not parse is never printed (it may carry a password the parser could not find).
 */
export function shownUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return NOT_A_URL;
  }
  if (!url.username && !url.password) return value;
  url.username = "";
  url.password = "";
  return url.href;
}
