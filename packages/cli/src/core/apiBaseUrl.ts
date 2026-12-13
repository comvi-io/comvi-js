import { apiUrl, redactText, redactUrl } from "@comvi/typegen";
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
 * The base the CLI adds `/v1/…` to, from a URL `isApiUrl` accepted, with trailing slashes taken
 * off its path. A URL whose path is exactly `/v1` (copied from the API docs) is its server root;
 * kept, it sent every request to `/v1/v1/…`. Any other path (a proxy at `/api/v1`, `/V1`) is a
 * prefix and is kept, and so are a query and a fragment.
 */
export function apiRoot(value: string): string {
  return rootOf(value).root;
}

function rootOf(value: string): { root: string; dropped: boolean } {
  const url = new URL(value);
  const path = url.pathname.replace(/\/+$/, "");
  const dropped = path === "/v1";
  return { root: `${url.origin}${dropped ? "" : path}${url.search}${url.hash}`, dropped };
}

/** `apiRoot`, saying so on stderr when it dropped a `/v1`. Called once, where the URL enters. */
export function apiRootNoticed(value: string): string {
  const { root, dropped } = rootOf(value);
  if (dropped) {
    console.error(
      `ℹ  ${redactUrl(value)} ends with /v1, which the CLI adds itself: using ${redactUrl(root)}`,
    );
  }
  return root;
}

export { apiUrl, redactText, redactUrl };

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
