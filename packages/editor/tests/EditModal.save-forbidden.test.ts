import { TEST_TARGET } from "./helpers/sessionDouble";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { nextTick, ref } from "vue";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import App from "../src/App.vue";
import { initApiConfig, resetApiConfig } from "../src/config/api";

// The real translation service, behind the extension's transport: the platform answers the
// save with a 403 that carries no message of its own.
vi.mock("../src/services/languageService", () => ({
  getLanguages: async () => [
    {
      id: 1,
      code: "en",
      name: "English",
      nativeName: "English",
      pluralForms: ["one", "other"],
      isSource: true,
    },
  ],
}));

vi.mock("../src/Core", async () => {
  const { sessionWritingTo } = await import("./helpers/sessionDouble");
  return { getSession: () => sessionWritingTo(vi.fn()) };
});

const STORED = {
  id: 1,
  key: "hero.title",
  namespaceId: 10,
  isPlural: false,
  namespace: "default",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  translations: {
    en: {
      id: 11,
      value: "Fresh coffee",
      status: "translated",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      createdBy: 1,
      reviewedBy: 1,
    },
  },
};

function transport(_path: string, init?: { method?: string }): Promise<Response> {
  if (init?.method === "PUT") {
    return Promise.resolve(
      new Response(JSON.stringify({ error: "Insufficient permissions" }), {
        status: 403,
        statusText: "Forbidden",
      }),
    );
  }
  return Promise.resolve(new Response(JSON.stringify(STORED), { status: 200 }));
}

function toastText(): string {
  return document.body.querySelector(".fixed.bottom-4")?.textContent ?? "";
}

describe("a save the platform refuses with 403", () => {
  let wrapper: VueWrapper;
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(async () => {
    initApiConfig(undefined, "core-a", { transport, baseUrl: "https://api.example.com" });
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    wrapper = mount(App, {
      props: {
        open: ref(true),
        translationKey: ref("hero.title"),
        translationNamespace: ref("default"),
        translationTarget: ref(TEST_TARGET),
        translationInstanceId: ref<string | undefined>("core-a"),
      },
      attachTo: document.body,
    });
    await flushPromises();
    const field = document.body.querySelector("textarea")!;
    field.value = "Fresh coffee, weekly";
    field.dispatchEvent(new Event("input"));
    await nextTick();
    [...document.body.querySelectorAll("button")]
      .find((b) => b.textContent?.trim() === "Save")!
      .click();
    await flushPromises();
  });

  afterEach(() => {
    wrapper.unmount();
    document.body.innerHTML = "";
    resetApiConfig();
  });

  it("the toast names the refusal without claiming a single cause", () => {
    expect(toastText()).toContain(
      "The platform refused this save (HTTP 403): the API key or its owner may not write here, or the organization is read-only.",
    );
  });

  it("the edit stays in the field and can be saved again", () => {
    const saveButton = [...document.body.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Save",
    )!;
    expect({
      field: document.body.querySelector("textarea")!.value,
      saveEnabled: !saveButton.disabled,
    }).toEqual({ field: "Fresh coffee, weekly", saveEnabled: true });
  });

  // A refusal is an answer, not a crash: no stack trace in the page's console.
  it("prints at most one console line and no stack trace", () => {
    expect(consoleError.mock.calls.length).toBeLessThanOrEqual(1);
    expect(consoleError.mock.calls.flat().some((arg) => arg instanceof Error)).toBe(false);
  });
});
