import { afterEach, beforeEach, describe, expect, it, vi, type MockedFunction } from "vitest";
import { ApiClient } from "../src/core/ApiClient";
import { ErrorCodes } from "../src/utils/errors";
import type { ProjectInfo } from "../src/types";

const projectInfo = { id: 123, name: "Test Project" } as ProjectInfo;

/** A server that never answers: the request settles only when it is aborted. */
function neverAnswers(_url: unknown, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => {
      reject(new DOMException("The operation was aborted", "AbortError"));
    });
  });
}

/** Tracks whether a promise has settled, without an unhandled rejection. */
function track<T>(promise: Promise<T>) {
  const state = { settled: false, error: undefined as unknown };
  promise.then(
    () => (state.settled = true),
    (error: unknown) => {
      state.settled = true;
      state.error = error;
    },
  );
  return state;
}

// A client timeout does not cancel a write: a proxy that holds the request
// while the API restarts (Caddy `lb_try_duration 30s`) still delivers it after
// the client gave up. A write therefore waits longer than the server chain
// does (Cloudflare's Proxy Read Timeout is 125 s; its 524 can arrive about a
// second later).
describe("writes wait longer than reads", () => {
  let fetchMock: MockedFunction<typeof fetch>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn() as MockedFunction<typeof fetch>;
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const client = (options: { timeout?: number } = {}) =>
    new ApiClient({ apiKey: "k", apiBaseUrl: "https://api.test.com", ...options });

  it("gives up on a read (GET) at 30 s", async () => {
    fetchMock.mockImplementation(neverAnswers);

    const read = track(client().validateApiKey());
    await vi.advanceTimersByTimeAsync(29_999);
    expect(read.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(read.error).toMatchObject({ code: ErrorCodes.API_TIMEOUT });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps a write (POST) pending past 126 s and gives up at 150 s, without a retry", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => projectInfo } as Response)
      .mockImplementationOnce(neverAnswers);

    const write = track(client().fillMissing({}));
    await vi.advanceTimersByTimeAsync(126_000);
    expect(write.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(23_999);
    expect(write.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(write.error).toMatchObject({
      code: ErrorCodes.API_TIMEOUT,
      message: expect.stringContaining("150000ms"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "POST" });
  });

  // A dry run only counts; it changes nothing, so it is held to the read budget.
  it("gives up on a dry-run POST at 30 s", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => projectInfo } as Response)
      .mockImplementationOnce(neverAnswers);

    const dryRun = track(client().fillMissing({ dryRun: true }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(dryRun.error).toMatchObject({
      code: ErrorCodes.API_TIMEOUT,
      message: expect.stringContaining("30000ms"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses an explicit `timeout` for writes too", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => projectInfo } as Response)
      .mockImplementationOnce(neverAnswers);

    const write = track(client({ timeout: 50 }).fillMissing({}));
    await vi.advanceTimersByTimeAsync(50);
    expect(write.error).toMatchObject({
      code: ErrorCodes.API_TIMEOUT,
      message: expect.stringContaining("50ms"),
    });
  });
});

describe("a programmatic timeout is validated like COMVI_TIMEOUT_MS", () => {
  // Each of these used to reach setTimeout, which fires it after about 1 ms.
  it.each([
    ["writeTimeout", Number.NaN],
    ["writeTimeout", Number.POSITIVE_INFINITY],
    ["writeTimeout", 0],
    ["writeTimeout", -1],
    ["writeTimeout", 2_147_483_648],
    ["timeout", Number.NaN],
    ["timeout", Number.POSITIVE_INFINITY],
    ["timeout", 2_147_483_648],
    ["commitTimeout", Number.NaN],
    ["commitTimeout", 2_147_483_648],
  ] as const)("refuses %s: %s", (name, value) => {
    expect(
      () => new ApiClient({ apiKey: "k", apiBaseUrl: "https://api.test.com", [name]: value }),
    ).toThrow(
      expect.objectContaining({
        code: ErrorCodes.INVALID_INPUT,
        message: expect.stringContaining(`${name} is ${value}`),
      }),
    );
  });

  it("accepts the largest delay a timer honours", () => {
    expect(
      () =>
        new ApiClient({
          apiKey: "k",
          apiBaseUrl: "https://api.test.com",
          writeTimeout: 2_147_483_647,
        }),
    ).not.toThrow();
  });
});
