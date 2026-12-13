import { scrubUrls, serverOf } from "@comvi/typegen";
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

/**
 * The CLI adds `/v1/…` to the base URL itself. A base whose path ends in `/v1` sends requests to
 * `…/v1/v1/…`: right behind a proxy that expects that prefix, wrong when the URL was copied from
 * the API docs. The URL is used as given; this only says so, on stderr.
 */
export function warnApiV1(value: string): void {
  let path: string;
  try {
    path = new URL(value).pathname.replace(/\/+$/, "");
  } catch {
    return;
  }
  if (!path.endsWith("/v1")) return;
  console.error(
    `⚠  apiBaseUrl for ${serverOf(value)} ends with /v1, and the CLI adds /v1 itself: requests go to ` +
      "…/v1/v1/…. Unless a proxy expects that prefix, remove /v1 from apiBaseUrl (or COMVI_API_BASE_URL).",
  );
}

export { scrubUrls, serverOf };

/** What a refused value is told it must be. */
export const API_URL_RULE = "an https URL (http only for localhost), without user:password";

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
