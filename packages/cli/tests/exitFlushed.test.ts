import { afterEach, describe, expect, it, vi } from "vitest";
import { exitFlushed } from "../src/utils/errors";

/**
 * The flush before exit, on any platform: the slow-pipe test of the built bin is red only
 * where stdout writes to a pipe asynchronously (macOS). Here a stream holds queued data and
 * reports its empty write done later.
 */
describe("exitFlushed", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("exits only after stdout has written what it holds", async () => {
    const order: string[] = [];
    let done: (() => void) | undefined;
    vi.spyOn(process.stdout, "writableLength", "get").mockReturnValue(65_536);
    vi.spyOn(process.stdout, "write").mockImplementation(((_: unknown, cb: () => void) => {
      done = cb;
      return false;
    }) as never);
    vi.spyOn(process.stderr, "writableLength", "get").mockReturnValue(0);
    vi.spyOn(process, "exit").mockImplementation(((code: number) => {
      order.push(`exit ${code}`);
    }) as never);

    const exiting = exitFlushed(1);
    await new Promise((r) => setImmediate(r));
    expect(order).toEqual([]);

    order.push("flushed");
    done!();
    await exiting;
    expect(order).toEqual(["flushed", "exit 1"]);
  });

  it("exits at once when nothing is queued", async () => {
    vi.spyOn(process.stdout, "writableLength", "get").mockReturnValue(0);
    vi.spyOn(process.stderr, "writableLength", "get").mockReturnValue(0);
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);

    await exitFlushed(0);
    expect(exit).toHaveBeenCalledWith(0);
  });
});
