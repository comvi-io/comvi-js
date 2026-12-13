import { describe, it, expect, vi } from "vitest";
import { isApiUrl, scrubUrls, serverOf, warnApiV1 } from "../src/core/apiBaseUrl";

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

describe("warnApiV1", () => {
  // QA: /v1 in the base URL sent requests to /v1/v1/…. The URL stays as given; stderr says so.
  it.each([
    ["https://api.comvi.io/v1", true],
    ["https://api.comvi.io/v1/", true],
    ["https://gw.test/api/v1?token=s3cret", true],
    ["https://api.comvi.io", false],
    ["https://api.comvi.io/v1x", false],
    ["https://api.comvi.io/?next=/v1", false],
    ["https://api.comvi.io?token=x/v1", false],
    ["https://api.comvi.io/gw#/v1", false],
    ["https://api.comvi.io/v1?token=x", true],
  ])("%s → warns: %s", (url, warns) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    warnApiV1(url);
    const said = errors.mock.calls.map((call) => String(call[0])).join("\n");
    errors.mockRestore();

    expect(said.includes("requests go to …/v1/v1/…")).toBe(warns);
    expect(said).not.toContain("s3cret");
  });
});

describe("serverOf / scrubUrls", () => {
  it("names a server by scheme, host and port only", () => {
    expect(serverOf("https://gw.test:8443/p4th-s3cret/v1?token=q#f")).toBe("https://gw.test:8443");
    expect(serverOf("not a url")).toBe("the API server");
  });

  it("takes every URL and path out of a text", () => {
    expect(
      scrubUrls(
        "Route GET:/v1/x?token=s3cret not found; see https://a.test/b?c=s3cret (code X) at path /gw/s3cret.",
      ),
    ).toBe("Route GET:<path> not found; see <url> (code X) at path <path>");
  });

  // CodeRabbit: a body may repeat one parameter of the query, without the URL around it.
  it("takes out a query or one parameter of it repeated alone", () => {
    expect(scrubUrls("Bad value in ?token=s3cret&locales=en")).toBe("Bad value in <query>");
    expect(scrubUrls("Unknown parameter &token=s3cret.")).toBe("Unknown parameter <query>");
    expect(scrubUrls("Is it 1 = 1? Yes & no")).toBe("Is it 1 = 1? Yes & no");
  });
});
