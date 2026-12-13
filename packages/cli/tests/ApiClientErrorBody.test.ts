import { describe, it, expect, vi, beforeEach, afterEach, type MockedFunction } from "vitest";
import { ApiClient } from "../src/core/ApiClient";
import { ErrorCodes, TypegenError } from "../src/utils/errors";
import type { ProjectInfo } from "../src/types";

const projectInfo = { id: 123, organizationId: 1, name: "P", sourceLocale: "en" } as ProjectInfo;

function failure(status: number, statusText: string, body: string): Response {
  return new Response(body === "" ? null : body, { status, statusText });
}

const push = (client: ApiClient) =>
  client.pushTranslations({ translations: { en: { default: { a: "A" } } }, forceMode: "override" });

async function rejectionOf(promise: Promise<unknown>): Promise<TypegenError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(TypegenError);
    return error as TypegenError;
  }
  throw new Error("expected the call to reject");
}

describe("ApiClient surfaces the platform's error body", () => {
  let fetchMock: MockedFunction<typeof fetch>;
  let client: ApiClient;

  beforeEach(() => {
    fetchMock = vi.fn() as MockedFunction<typeof fetch>;
    vi.stubGlobal("fetch", fetchMock);
    client = new ApiClient({ apiKey: "k", apiBaseUrl: "https://api.test.com", timeout: 1000 });
    fetchMock.mockResolvedValueOnce(Response.json(projectInfo));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports the message and code of a 409 import conflict, keeping meta as details", async () => {
    fetchMock.mockResolvedValueOnce(
      failure(
        409,
        "Conflict",
        JSON.stringify({
          code: "IMPORT_CONFLICTS",
          message: "Resolve 2 conflicting keys",
          meta: { count: 2 },
        }),
      ),
    );

    const error = await rejectionOf(push(client));

    expect(error.message).toBe(
      "Failed to push translations: 409 Conflict (IMPORT_CONFLICTS): Resolve 2 conflicting keys",
    );
    expect(error.code).toBe(ErrorCodes.API_FETCH_FAILED);
    expect(error.details).toEqual({
      status: 409,
      code: "IMPORT_CONFLICTS",
      message: "Resolve 2 conflicting keys",
      meta: { count: 2 },
    });
  });

  it("reports the message of a 5xx JSON body", async () => {
    fetchMock.mockResolvedValueOnce(
      failure(503, "Service Unavailable", JSON.stringify({ message: "Import queue is full" })),
    );

    const error = await rejectionOf(push(client));

    expect(error.message).toBe(
      "Failed to push translations: 503 Service Unavailable: Import queue is full",
    );
  });

  it("falls back to the status line for a malformed JSON body", async () => {
    fetchMock.mockResolvedValueOnce(failure(500, "Internal Server Error", "{not json"));

    const error = await rejectionOf(push(client));

    expect(error.message).toBe("Failed to push translations: 500 Internal Server Error");
    expect(error.details).toEqual({ status: 500 });
  });

  it("falls back to the status line for an empty body", async () => {
    fetchMock.mockResolvedValueOnce(failure(502, "Bad Gateway", ""));

    const error = await rejectionOf(push(client));

    expect(error.message).toBe("Failed to push translations: 502 Bad Gateway");
  });

  it("reads the body of a GET failure that is not retried", async () => {
    // fetchTranslations needs no project lookup
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      failure(422, "Unprocessable Entity", JSON.stringify({ message: "Unknown locale xx" })),
    );

    const error = await rejectionOf(client.fetchTranslations({ locales: ["xx"] }));

    expect(error.message).toBe(
      "Failed to fetch translations: 422 Unprocessable Entity: Unknown locale xx",
    );
  });

  it("keeps a multi-line message to one line and bounds its length", async () => {
    fetchMock.mockResolvedValueOnce(
      failure(
        400,
        "Bad Request",
        JSON.stringify({ message: `line one\nline two ${"x".repeat(900)}` }),
      ),
    );

    const error = await rejectionOf(push(client));

    expect(error.message).not.toContain("\n");
    expect(
      error.message.startsWith("Failed to push translations: 400 Bad Request: line one line two"),
    ).toBe(true);
    expect(error.message.length).toBeLessThanOrEqual(600);
  });

  // QA 2026-12-12: a 404 said what failed, not what to do.
  it("tells a missing project from a wrong server in a 404", async () => {
    fetchMock.mockResolvedValueOnce(
      failure(
        404,
        "Not Found",
        JSON.stringify({ code: "PROJECT_NOT_FOUND", message: "Project not found." }),
      ),
    );
    expect((await rejectionOf(push(client))).message).toBe(
      "Failed to push translations: 404 Not Found (PROJECT_NOT_FOUND): Project not found. " +
        "The API key's project is gone, or the key belongs to another server: check COMVI_API_KEY and apiBaseUrl.",
    );

    fetchMock.mockResolvedValueOnce(
      failure(
        404,
        "Not Found",
        JSON.stringify({ code: "KEY_NOT_FOUND", message: "Key not found" }),
      ),
    );
    expect((await rejectionOf(client.fetchTranslations())).message).toBe(
      "Failed to fetch translations: 404 Not Found (KEY_NOT_FOUND): Key not found",
    );

    fetchMock.mockResolvedValueOnce(
      failure(
        404,
        "Not Found",
        JSON.stringify({ message: "Route GET:/v1/translations not found" }),
      ),
    );
    expect((await rejectionOf(client.fetchTranslations())).message).toBe(
      "Failed to fetch translations: 404 Not Found: Route GET:/v1/translations not found. " +
        "https://api.test.com has no such route: check that apiBaseUrl (or COMVI_API_BASE_URL) is the Comvi API server, or update the platform.",
    );
  });

  // A key limited to some locales may not create a namespace (platform #388): its 403 is no scope problem.
  it("explains a push refused for a locale-restricted key, without the scope advice", async () => {
    fetchMock.mockResolvedValueOnce(
      failure(
        403,
        "Forbidden",
        JSON.stringify({
          code: "FORBIDDEN",
          message: "This operation affects all locales and requires unrestricted project access",
        }),
      ),
    );

    const message = (await rejectionOf(push(client))).message;

    expect(message).toContain("requires unrestricted project access");
    expect(message).toContain(
      "A key limited to some locales cannot create a namespace: the push names a namespace the project does not have yet. " +
        "Create it with a key without locale limits (push it once with that key, or add it in the project), then push again.",
    );
    expect(message).not.toContain("translations:write");
  });

  // Codex review (F): a gateway token in the base URL's query never reaches a message.
  it("names the server by origin and path only, never its query", async () => {
    const gated = new ApiClient({
      apiKey: "k",
      apiBaseUrl: "https://api.test.com/gw?token=s3cret#frag",
      timeout: 1000,
    });
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(failure(401, "Unauthorized", ""));
    fetchMock.mockResolvedValueOnce(failure(404, "Not Found", JSON.stringify({ message: "nope" })));

    const messages = [
      (await rejectionOf(gated.validateApiKey())).message,
      (await rejectionOf(gated.fetchTranslations())).message,
    ];

    expect(messages[0]).toContain("Invalid API key: https://api.test.com/gw rejected it (401)");
    expect(messages[1]).toContain(". https://api.test.com/gw has no such route");
    expect(messages.join("\n")).not.toMatch(/s3cret|frag/);
  });

  // Codex review 2 (H2): a 404 body that repeats the route repeats its query too.
  it("takes the query out of a route the error body repeats", async () => {
    const gated = new ApiClient({
      apiKey: "k",
      apiBaseUrl: "https://api.test.com/gw?token=s3cret",
      timeout: 1000,
    });
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      failure(
        404,
        "Not Found",
        JSON.stringify({ message: "Route GET:/gw/v1/project?token=s3cret not found" }),
      ),
    );

    const message = (await rejectionOf(gated.validateApiKey())).message;

    expect(message).toContain("Route GET:/gw/v1/project not found");
    expect(message).not.toContain("s3cret");
  });

  // Codex review 3 (1): redacted after JSON decoding, so an escaped route is caught too.
  it("takes the query out of a JSON-escaped route the error body repeats", async () => {
    const gated = new ApiClient({
      apiKey: "k",
      apiBaseUrl: "https://api.test.com/gw?token=s3cret",
      timeout: 1000,
    });
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      failure(
        404,
        "Not Found",
        '{"message":"Route GET:\\/gw\\/v1\\/project?token\\u003ds3cret not found"}',
      ),
    );

    const message = (await rejectionOf(gated.validateApiKey())).message;

    expect(message).toContain("Route GET:/gw/v1/project not found");
    expect(message).not.toContain("s3cret");
  });

  // Codex review 3 (4): a fragment `#code` takes nothing out of the JSON body itself.
  it("keeps the body's code under a base URL whose fragment is #code", async () => {
    const gated = new ApiClient({
      apiKey: "k",
      apiBaseUrl: "https://api.test.com/gw#code",
      timeout: 1000,
    });
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      failure(404, "Not Found", JSON.stringify({ code: "PROJECT_NOT_FOUND", message: "Gone" })),
    );

    const message = (await rejectionOf(gated.validateApiKey())).message;

    expect(message).toContain("(PROJECT_NOT_FOUND)");
    expect(message).toContain("The API key's project is gone");
  });
});
