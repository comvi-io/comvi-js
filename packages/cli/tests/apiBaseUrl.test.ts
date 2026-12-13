import { describe, it, expect } from "vitest";
import { apiRoot, isApiUrl } from "../src/core/apiBaseUrl";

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
    ["https://api.comvi.io/V1", "https://api.comvi.io"],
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
