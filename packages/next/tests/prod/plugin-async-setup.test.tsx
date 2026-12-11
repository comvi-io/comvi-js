/**
 * Production (`__DEV__` false): a plugin whose `setup` is async (JS or a cast) is not checked,
 * and the provider's teardown calls nothing on its promise, under Strict Mode's disconnect too.
 */
import React, { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Plugin } from "@comvi/react";
import { I18nProvider as Boundary } from "../../src/client/I18nProvider";
import { I18nClientOptions } from "../../src/client/I18nClientOptions";

describe("production: an async plugin setup in <I18nClientOptions plugins>", () => {
  it("Strict Mode's cleanup and the unmount throw nothing, now or later", async () => {
    const down = vi.fn();
    const async = {
      name: "async",
      async setup() {
        return down;
      },
    } as unknown as Plugin;
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { unmount } = render(
        <StrictMode>
          <I18nClientOptions plugins={[async]}>
            <Boundary
              payload={{
                locale: "en",
                timeZone: "UTC",
                serverNow: 0,
                catalogs: { default: { en: { hi: "Hi" } } },
              }}
            >
              <p>page</p>
            </Boundary>
          </I18nClientOptions>
        </StrictMode>,
      );
      await act(async () => {});
      unmount();
      expect(() => vi.runOnlyPendingTimers()).not.toThrow();
      expect(down).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
