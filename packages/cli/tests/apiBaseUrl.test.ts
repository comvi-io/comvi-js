import { describe, it, expect } from "vitest";
import { apiRoot, apiUrl, isApiUrl, redactText, redactUrl } from "../src/core/apiBaseUrl";

/**
 * Release security review M1: the API key goes to `apiBaseUrl`, which a committed
 * `.comvirc.json` may set. Only `https:`, or `http:` to this machine; never a URL with
 * credentials in it.
 */
describe("isApiUrl", () => {
  it.each([
    "https://api.comvi.io",
    "HTTPS://API.TEST.COM/v1",
    "http://localhost:3000/",
    "http://127.0.0.1:8080",
    "http://[::1]:3000",
    "https://tms.example.com:8443/api",
  ])("accepts %s", (value) => {
    expect(isApiUrl(value)).toBe(true);
  });

  it.each([
    "",
    "api.comvi.io",
    "not a url",
    "ftp://api.comvi.io",
    "file:///etc/passwd",
    "javascript:1",
    "http://api.comvi.io",
    "http://evil.test",
    "http://localhost.evil.test",
    "http://127.0.0.2",
    "https://user:pass@api.comvi.io",
    "https://user@api.comvi.io",
    "https://:pass@api.comvi.io",
  ])("rejects %j", (value) => {
    expect(isApiUrl(value)).toBe(false);
  });
});

/** QA 2026-12-12: `--api-url …/v1` sent every request to `/v1/v1/…` (404). */
describe("apiRoot", () => {
  it.each([
    ["https://api.comvi.io/v1", "https://api.comvi.io"],
    ["https://api.comvi.io/v1/", "https://api.comvi.io"],
    // Codex review 2 (M4): exactly /v1, case included; trailing slashes go first, so /v1// is
    // the same root in `init` and in every later command. A query and a fragment are kept.
    ["https://api.comvi.io/V1", "https://api.comvi.io/V1"],
    ["https://api.comvi.io/v1//", "https://api.comvi.io"],
    ["https://api.comvi.io/v1?token=t#f", "https://api.comvi.io?token=t#f"],
    ["https://tms.example.com/api/v1/?token=t", "https://tms.example.com/api/v1?token=t"],
    ["http://localhost:3000/v1", "http://localhost:3000"],
    ["https://api.comvi.io/", "https://api.comvi.io"],
    ["https://api.comvi.io", "https://api.comvi.io"],
    // Only a path that is /v1 alone: a proxy prefix that ends in /v1 is kept.
    ["https://tms.example.com/api/v1", "https://tms.example.com/api/v1"],
    ["https://tms.example.com/v10", "https://tms.example.com/v10"],
    ["https://tms.example.com/v1x", "https://tms.example.com/v1x"],
    ["https://tms.example.com/v1/v1", "https://tms.example.com/v1/v1"],
    // A one-label host named v1 is a host, not a path.
    ["https://v1/", "https://v1"],
    ["https://v1", "https://v1"],
  ])("%s → %s", (value, root) => {
    expect(apiRoot(value)).toBe(root);
  });
});

describe("apiRoot is stable", () => {
  it.each([
    "https://api.comvi.io/v1//",
    "https://api.comvi.io/V1/",
    "https://x.test/api/v1/?t=1#f",
  ])("%s: the root of the root is the root", (value) => {
    expect(apiRoot(apiRoot(value))).toBe(apiRoot(value));
  });
});

// Codex review 2 (M4): a route goes into the pathname, never after a query or into a fragment.
describe("apiUrl", () => {
  it.each([
    ["https://api.comvi.io", "/v1/project", "https://api.comvi.io/v1/project"],
    ["https://x.test/api/", "/v1/project", "https://x.test/api/v1/project"],
    ["https://x.test/gw?token=t#frag", "/v1/project", "https://x.test/gw/v1/project?token=t#frag"],
    [
      "https://x.test/gw?token=t",
      "/v1/translations?locales=de&namespaces=a",
      "https://x.test/gw/v1/translations?token=t&locales=de&namespaces=a",
    ],
  ])("%s + %s → %s", (base, path, url) => {
    expect(apiUrl(base, path)).toBe(url);
  });
});

// Codex review 2 (H2): one redaction for every URL a message names.
describe("redactUrl and redactText", () => {
  it("keeps origin and path only", () => {
    expect(redactUrl("https://x.test/gw/?token=s3cret#frag")).toBe("https://x.test/gw/");
    expect(redactUrl("https://x.test/?token=s3cret")).toBe("https://x.test");
  });

  it("takes a query echoed in a body out", () => {
    const url = "https://x.test/gw/v1/project?token=s3cret#frag";
    expect(redactText("Route GET:/gw/v1/project?token=s3cret not found", url)).toBe(
      "Route GET:/gw/v1/project not found",
    );
    // Codex review 3 (4): only `?query` and `#fragment` as written, never other text.
    expect(redactText("token=s3cret", url)).toBe("token=s3cret");
    expect(redactText('{"code":"X"}', "https://x.test/gw#code")).toBe('{"code":"X"}');
  });
});
