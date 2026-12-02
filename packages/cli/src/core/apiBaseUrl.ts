import { dotenvSourceOf } from "./EnvLoader";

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

/** Where the API key or its destination came from. `dotenv` and `file` are checkout content. */
export type ApiSource = "shell" | "flag" | "dotenv" | "file";

/** Which source a `COMVI_API_*` variable that is set came from: the shell, or a loaded `.env`. */
export function envSource(name: string): "shell" | "dotenv" {
  return dotenvSourceOf(name) === undefined ? "shell" : "dotenv";
}

/**
 * Whether a key from `key` may be sent to `url`, which came from `origin`. The default origin and
 * this machine take any key; an origin from the shell or a flag is the developer's own; an origin
 * from a checkout file (a `.env`, `.comvirc.json`) confirms only a key from that same file, so a
 * change to the repository cannot redirect a key the developer brought.
 */
export function keyMayGo(key: ApiSource, origin: ApiSource, url: string): boolean {
  const parsed = new URL(url);
  return (
    origin === "shell" ||
    origin === "flag" ||
    origin === key ||
    parsed.origin === "https://api.comvi.io" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
  );
}

/** The fix a refused destination names. */
export const KEY_DESTINATION_FIX =
  "A file in the checkout cannot choose where your key goes: set COMVI_API_BASE_URL in your shell or CI to confirm it";
