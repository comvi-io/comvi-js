import { afterEach, describe, expect, it } from "vitest";
import { ref } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import ModalHeader from "../src/components/editModal/ModalHeader.vue";
import ModalFooter from "../src/components/editModal/ModalFooter.vue";

// On a right-to-left page the modal inherits `rtl`. An element with a `dir` attribute is
// isolated by the browser (`unicode-bidi: isolate`) and lays out in its own direction, so the
// nearest `dir` above each mixed-direction label must say `ltr`: otherwise bidi reordering
// prints "greeting.hello :Key" and "S TO SAVE⌘". happy-dom has no layout; this pins the DOM.

let page: HTMLElement;
let wrapper: VueWrapper;

function onRtlPage<T>(component: T, options: Record<string, unknown>) {
  page = document.createElement("div");
  page.setAttribute("dir", "rtl");
  document.body.append(page);
  wrapper = mount(component as never, { ...options, attachTo: page });
}

const directionOf = (el: Element) => el.closest("[dir]")?.getAttribute("dir");

afterEach(() => {
  wrapper.unmount();
  page.remove();
});

describe("the modal's labels on a right-to-left page", () => {
  it("the key line runs left to right, its label before the key", () => {
    onRtlPage(ModalHeader, {
      props: {
        translationKey: ref("greeting.hello"),
        translationNamespace: ref("account"),
        languages: [],
        selectedLanguageCodes: [],
      },
      global: {
        stubs: {
          DialogTitle: { template: "<h2><slot /></h2>" },
          DialogDescription: { template: "<p><slot /></p>" },
        },
      },
    });

    const code = wrapper.find("code").element;
    const label = [...wrapper.findAll("span")].find((s) => s.text() === "Key:")!.element;
    expect(code.textContent).toBe("greeting.hello");
    expect({ key: directionOf(code), label: directionOf(label) }).toEqual({
      key: "ltr",
      label: "ltr",
    });
  });

  it("the save shortcut runs left to right", () => {
    onRtlPage(ModalFooter, {
      global: {
        provide: {
          translationManager: { isSaving: ref(false), hasUnsavedChanges: ref(false) },
          handleSaveOnly: async () => null,
          handleSaveAndClose: async () => {},
        },
      },
    });

    const shortcut = [...wrapper.findAll("span")].find((s) => s.text().endsWith("to save"))!;
    expect(directionOf(shortcut.element)).toBe("ltr");
  });
});
