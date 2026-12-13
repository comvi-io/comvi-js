/**
 * An API URL for a message: origin and path, never a query or fragment (a gateway token may sit
 * there). Every message that names the API server goes through it.
 */
export function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return "the API server";
  }
}

/**
 * `text` with the query and fragment of `urls` taken out: an error body may repeat the route it
 * was asked for, query included. Only `?query` and `#fragment` as written are removed, never
 * other text, so give it decoded text (a JSON body's `message`, not its raw JSON).
 */
export function redactText(text: string, ...urls: string[]): string {
  let out = text;
  for (const value of urls) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    for (const part of [url.search, url.hash]) {
      if (part.length > 1) out = out.split(part).join("");
    }
  }
  return out;
}

/** The base URL with trailing slashes taken off its path only; query and fragment as given. */
export function apiBase(value: string): string {
  const url = new URL(value);
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}${url.search}${url.hash}`;
}

/**
 * `path` (`/v1/…`, with an optional `?query`) under the base URL: added to its pathname, its own
 * query merged into the base's, the fragment kept, so a base with `?token=…` still routes.
 */
export function apiUrl(base: string, path: string): string {
  const url = new URL(base);
  const at = path.indexOf("?");
  const pathname = at === -1 ? path : path.slice(0, at);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${pathname}`;
  if (at !== -1) {
    for (const [name, value] of new URLSearchParams(path.slice(at + 1))) {
      url.searchParams.append(name, value);
    }
  }
  return url.toString();
}
