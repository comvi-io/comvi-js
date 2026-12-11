import { afterEach, describe, expect, it, vi } from "vitest";
import { cliFetch } from "../src/core/typegen";

/** The typegen schema fetch's retry policy, against a fake transport and a fake clock. */
describe("cliFetch retries", () => {
  afterEach(() => void vi.useRealTimers());

  const answers = (...responses: Array<() => Response>) => {
    const calls: number[] = [];
    const base = (async () => {
      calls.push(Date.now());
      return responses[calls.length - 1]();
    }) as typeof fetch;
    return { base, calls };
  };

  it.each([
    ["no Retry-After", {}, 500],
    ["Retry-After: 2", { "retry-after": "2" }, 2000],
  ])("waits before retrying a 503 with %s", async (_, headers, wait) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const { base, calls } = answers(
      () => new Response(null, { status: 503, headers }),
      () => new Response("{}", { status: 200 }),
    );

    const done = cliFetch(10_000, base)("https://api.test/v1/x");
    await vi.advanceTimersByTimeAsync(wait - 1);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await done).status).toBe(200);
    expect(calls[1] - calls[0]).toBe(wait);
  });
});
