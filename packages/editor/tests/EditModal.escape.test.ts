import { TEST_TARGET } from "./helpers/sessionDouble";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import App from "../src/App.vue";

vi.mock("../src/services/translationService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // `cart.items` is stored as a plural, so each plural form gets a "?" of its own.
  getTranslation: async (key: string) =>
    key === "cart.items"
      ? { key, isPlural: true, translations: { en: { one: "# item", other: "# items" } } }
      : { key, isPlural: false, translations: { en: { other: "Fresh coffee" } } },
  saveTranslation: vi.fn(),
}));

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

vi.mock("../src/config/api", () => ({ isDemoMode: () => false }));

const open = ref(true);

const editDialog = () => document.body.querySelector('[role="dialog"]');
const field = () => document.body.querySelector("textarea")!;
const themeButton = () =>
  document.body.querySelector<HTMLElement>('button[aria-label^="Switch to"]')!;
/** The "?" beside "Add variants": a tooltip trigger. */
const helpIcon = () => document.body.querySelector<HTMLElement>("[data-grace-area-trigger]")!;

/** Escape as the browser sends it: to the focused element, bubbling to the window. */
async function pressEscape() {
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  await flushPromises();
}

async function edit(value: string) {
  field().value = value;
  field().dispatchEvent(new Event("input"));
  await nextTick();
}

describe("Escape in the edit modal", () => {
  let wrapper: VueWrapper;

  async function openOn(key: string) {
    open.value = true;
    wrapper = mount(App, {
      props: {
        open,
        translationKey: ref(key),
        translationNamespace: ref("default"),
        translationTarget: ref(TEST_TARGET),
        translationInstanceId: ref<string | undefined>("core-a"),
        "onUpdate:open": (value: boolean) => (open.value = value),
      },
      attachTo: document.body,
    });
    await flushPromises();
  }

  beforeEach(() => openOn("hero.title"));

  afterEach(() => {
    wrapper.unmount();
    document.body.innerHTML = "";
  });

  describe("no edits → the modal closes on the first press", () => {
    it("focus in a translation field", async () => {
      field().focus();
      await pressEscape();
      expect(open.value).toBe(false);
    });

    it("focus on a header button", async () => {
      themeButton().focus();
      await pressEscape();
      expect(open.value).toBe(false);
    });

    // Focus opens the icon's tooltip, a layer of its own above the modal.
    it("focus on a help icon, its tooltip open", async () => {
      helpIcon().focus();
      await flushPromises();
      expect(document.body.textContent).toContain("Create different translations");

      await pressEscape();

      expect(open.value).toBe(false);
    });
  });

  it("no edits, plurals on, focus on a plural form's help icon → the modal closes", async () => {
    wrapper.unmount();
    await openOn("cart.items");
    const formIcon = [
      ...document.body.querySelectorAll<HTMLElement>("[data-grace-area-trigger]"),
    ].at(-1)!;
    formIcon.focus();
    await flushPromises();
    expect(document.body.textContent).toContain("Examples:");

    await pressEscape();

    expect(open.value).toBe(false);
  });

  describe("unsaved edits → the modal stays open and asks about them", () => {
    it.each([
      ["focus in a translation field", () => field()],
      ["focus on a header button", () => themeButton()],
      ["focus on a help icon, its tooltip open", () => helpIcon()],
    ])("%s", async (_, target) => {
      await edit("Fresh coffee, weekly");
      target().focus();
      await flushPromises();

      await pressEscape();

      expect({ open: open.value, dialog: !!editDialog() }).toEqual({ open: true, dialog: true });
      expect(document.body.textContent).toContain("Unsaved Changes");
    });
  });
});
